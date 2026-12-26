import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import { ArteError, sanitizeImageUrl } from './utils.ts';

export const STOCK_FORM_WIRE_NAME = 'app.front.features.professional-area.stock-check-form';
export const STOCK_FORM_SELECTOR = `[wire\\:name="${STOCK_FORM_WIRE_NAME}"]`;

const ALLOWED_LIVEWIRE_HOSTS = new Set(['arte-international.com', 'www.arte-international.com']);
const GENERIC_HEADERS = [
  'check our stock',
  'result',
  'résultat',
  'resultat',
  'votre recherche',
  'stock check',
  'recherche',
];

export interface LivewireState {
  snapshot: string;
  token: string;
  updateUrl: string;
}

export interface ParsedBatchesAndProduct {
  batches: string[];
  productName: string | undefined;
  imageUrl: string | undefined;
}

export function throwIfStockMaintenance(form: ReturnType<CheerioAPI>): void {
  if (form.find('input, select').length) return;
  if (/temporarily unavailable|maintenance/i.test(form.text())) {
    throw new ArteError(
      'Hệ thống tra tồn của ARTE đang bảo trì, vui lòng thử lại sau',
      'UPSTREAM_MAINTENANCE',
      503
    );
  }
}

export function isLoginPage(html: string): boolean {
  if (!html || typeof html !== 'string') return false;
  const $ = cheerio.load(html);
  const hasPasswordInput = $('input[type="password"], input[name="password"]').length > 0;
  const hasEmailOrUserInput =
    $('input[name="email"], input[type="email"], input[name="username"]').length > 0;
  const hasLoginForm =
    $('form[action*="/login"], form[action*="account.arte-international.com"]').length > 0;
  return hasPasswordInput && (hasEmailOrUserInput || hasLoginForm);
}

/**
 * Chọn đúng component form kiểm tra tồn kho, không lấy bừa component Livewire đầu tiên trên trang.
 */
export function extractStockFormSnapshot(htmlOrCheerio: string | CheerioAPI): string {
  const $ = typeof htmlOrCheerio === 'string' ? cheerio.load(htmlOrCheerio) : htmlOrCheerio;

  const compByName = $(STOCK_FORM_SELECTOR);
  if (compByName.length > 0) {
    let snapshot = compByName.attr('wire:snapshot');
    if (!snapshot) {
      snapshot =
        compByName.closest('[wire\\:snapshot]').attr('wire:snapshot') ||
        compByName.find('[wire\\:snapshot]').attr('wire:snapshot');
    }
    if (snapshot) return snapshot;
  }

  const codeInput = $(
    'input[name="code"], input[wire\\:model="code"], input[wire\\:model\\.live="code"]'
  ).first();
  if (codeInput.length > 0) {
    const snap = codeInput.closest('[wire\\:snapshot]').attr('wire:snapshot');
    if (snap) return snap;
  }

  throw new ArteError(
    'Không tìm thấy Livewire snapshot cho form kiểm tra tồn kho trên trang ARTE',
    'UPSTREAM_SNAPSHOT_MISSING',
    502
  );
}

export function parseLivewireStateFromHtml(html: string, stockPageUrl: string): LivewireState {
  const $ = cheerio.load(html);
  throwIfStockMaintenance($(STOCK_FORM_SELECTOR));

  const snapshot = extractStockFormSnapshot($);

  const scriptEl = $('script[data-update-uri]').first();
  let rawUpdateUri = scriptEl.attr('data-update-uri');
  let token = scriptEl.attr('data-csrf');

  if (!rawUpdateUri) {
    const configMatch = html.match(/livewireScriptConfig\s*=\s*({[\s\S]*?});/);
    if (configMatch) {
      try {
        const config = JSON.parse(configMatch[1]) as { uri?: string; csrf?: string };
        if (config.uri) rawUpdateUri = config.uri;
        if (config.csrf && !token) token = config.csrf;
      } catch {
        // Bỏ qua nếu không phải JSON hợp lệ
      }
    }
  }

  if (!token) {
    const inputVal = $('input[name="_token"]').val();
    token =
      $('meta[name="csrf-token"]').attr('content') ||
      (typeof inputVal === 'string' ? inputVal : undefined);
  }

  if (!rawUpdateUri) {
    throw new ArteError(
      'Không tìm thấy endpoint Livewire hợp lệ trên trang ARTE',
      'UPSTREAM_ENDPOINT_MISSING',
      502
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUpdateUri, stockPageUrl);
  } catch {
    throw new ArteError('Endpoint Livewire không hợp lệ', 'UPSTREAM_ENDPOINT_MISSING', 502);
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    !ALLOWED_LIVEWIRE_HOSTS.has(parsedUrl.hostname.toLowerCase())
  ) {
    throw new ArteError(
      'Endpoint Livewire không thuộc tên miền được phép của ARTE',
      'UPSTREAM_ENDPOINT_MISSING',
      502
    );
  }

  if (!/^\/_livewire\/[A-Za-z0-9_-]+\/update$/.test(parsedUrl.pathname)) {
    throw new ArteError('Đường dẫn endpoint Livewire không hợp lệ', 'UPSTREAM_ENDPOINT_MISSING', 502);
  }

  if (!token) {
    throw new ArteError(
      'Không tìm thấy CSRF token Livewire trên trang ARTE',
      'UPSTREAM_TOKEN_MISSING',
      502
    );
  }

  return {
    snapshot,
    token: String(token).trim(),
    updateUrl: parsedUrl.href,
  };
}

function isGenericHeader(str: string | undefined): boolean {
  if (!str) return true;
  const lower = str.trim().toLowerCase();
  return GENERIC_HEADERS.some(h => lower === h || lower.startsWith(`${h} `));
}

export function extractProductName(
  $: CheerioAPI,
  html: string,
  reference?: string
): string | undefined {
  for (const sel of ['.product-name', '.product-title', '[data-product-name]']) {
    const el = $(sel).first();
    if (el.length > 0) {
      const text = el.text().trim();
      if (text && !isGenericHeader(text)) return text;
    }
  }

  if (reference) {
    const escapedRef = reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const refRegex = new RegExp(`([\\p{L}\\p{N}\\s'.,/\\-_]+[–—\\-]\\s*${escapedRef})`, 'u');

    let found: string | undefined;
    $('h1, h2, h3, h4, div, p, span').each((_, el) => {
      if (found) return;
      if ($(el).children().length > 3) return;
      const text = $(el).text().trim();
      if (text && !isGenericHeader(text) && text.length < 100) {
        const match = text.match(refRegex);
        if (match) found = match[1].trim();
      }
    });
    if (found) return found;

    const rawMatch = html.match(refRegex);
    if (rawMatch) {
      const candidate = rawMatch[1].trim();
      if (!isGenericHeader(candidate)) return candidate;
    }
  }

  const imgAlt = $('img')
    .map((_, el) => $(el).attr('alt'))
    .get();
  for (const alt of imgAlt) {
    if (alt && !isGenericHeader(alt) && !/^arte|logo|icon|image$/i.test(alt.trim())) {
      if (reference && !alt.includes(reference)) {
        return `${alt.trim()} – ${reference}`;
      }
      return alt.trim();
    }
  }

  return undefined;
}

export function extractBatchesAndProduct(html: string, reference?: string): ParsedBatchesAndProduct {
  const $ = cheerio.load(html);
  const batches: string[] = [];

  const batchSelect = $(
    'select[name="batch"], select[wire\\:model="batch"], select[wire\\:model\\.live="batch"]'
  );
  const selectToUse =
    batchSelect.length > 0
      ? batchSelect
      : $('select').filter((_, el) => $(el).find('option').length > 1);

  selectToUse.find('option').each((_, opt) => {
    const val = $(opt).attr('value');
    const text = $(opt).text().trim();
    const candidate = val !== undefined && val !== null ? String(val).trim() : text;
    if (
      candidate &&
      !/^choose|^select|^--|^placeholder/i.test(candidate) &&
      !/^choose|^select|^--|^placeholder/i.test(text)
    ) {
      if (!batches.includes(candidate)) batches.push(candidate);
    }
  });

  const productName = extractProductName($, html, reference);

  let imageUrl: string | undefined;
  $('img').each((_, img) => {
    if (imageUrl) return;
    const src = $(img).attr('src') || $(img).attr('data-src');
    const sanitized = sanitizeImageUrl(src);
    if (sanitized) imageUrl = sanitized;
  });

  return { batches, productName, imageUrl };
}

export function classifyAvailability(html: string): { available: boolean; message: string } {
  const text = cheerio.load(html).text();

  if (
    /The required quantity is not available/i.test(text) ||
    /La quantité requise n'est pas disponible/i.test(text)
  ) {
    return { available: false, message: 'The required quantity is not available.' };
  }

  if (
    /The required quantity is available/i.test(text) ||
    /La quantité requise est disponible/i.test(text)
  ) {
    return { available: true, message: 'The required quantity is available.' };
  }

  throw new ArteError(
    'Không thể xác định trạng thái tồn kho từ ARTE',
    'UPSTREAM_UNCLASSIFIED',
    502
  );
}
