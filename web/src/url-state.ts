import type { CompanyKey, StockStatus } from '@shared/catalog';
import type { SeasonMode } from './theme/tet/season';

export type ScreenKey = 'stock' | 'stocktake' | 'accounts' | 'arte' | 'sandberg';

export interface AppUrlState {
  company: CompanyKey;
  screen: ScreenKey;
  sheetId: number | null;
  warehouse: string;
  category: string;
  status: StockStatus | '';
  discontinued: boolean;
  q: string;
  seasonOverride: SeasonMode | null;
}

export const COMPANY_STORAGE_KEY = 'selectedCompany';

const VALID_STATUSES = new Set<StockStatus>(['in', 'low', 'held', 'incoming', 'out']);
const LEGACY_KEYS = ['company', 'warehouse', 'category', 'discontinued', 'sort', 'view', 'density', 'w'];

export function normalizeCompany(raw: string | null | undefined): CompanyKey | null {
  if (!raw) return null;
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'bonario') return 'bonario';
  if (lowered === 'ordinaire') return 'ordinaire';
  return null;
}

export function readSavedCompany(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof localStorage !== 'undefined'
    ? localStorage
    : null
): CompanyKey {
  try {
    return normalizeCompany(storage?.getItem(COMPANY_STORAGE_KEY)) ?? 'bonario';
  } catch {
    return 'bonario';
  }
}

export function saveCompany(
  company: CompanyKey,
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof localStorage !== 'undefined'
    ? localStorage
    : null
): void {
  try {
    storage?.setItem(COMPANY_STORAGE_KEY, company);
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage ở chế độ riêng tư.
  }
}

function cleanWarehouse(raw: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed === 'Kho ARTE' || trimmed === 'Kho Gimmersta') {
    return '';
  }
  return trimmed.replace(/\/Stock$/i, '');
}

function cleanCategory(raw: string | null): string {
  if (!raw) return '';
  return raw.trim().replace(/^(BON|ORD)\s*\/\s*/i, '');
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const num = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function parseScreen(rawScreen: string | null, rawWarehouse: string | null): ScreenKey {
  if (rawScreen === 'kiem-kho') return 'stocktake';
  if (rawScreen === 'tai-khoan') return 'accounts';
  if (rawScreen === 'arte') return 'arte';
  if (rawScreen === 'sandberg') return 'sandberg';
  if (rawWarehouse?.trim() === 'Kho ARTE') return 'arte';
  if (rawWarehouse?.trim() === 'Kho Gimmersta') return 'sandberg';
  return 'stock';
}

function screenToParam(screen: ScreenKey): string | null {
  if (screen === 'stocktake') return 'kiem-kho';
  if (screen === 'accounts') return 'tai-khoan';
  if (screen === 'arte' || screen === 'sandberg') return screen;
  return null;
}

export function parseUrlState(
  search: string,
  savedCompany: CompanyKey = 'bonario'
): { state: AppUrlState; needsRewrite: boolean } {
  const params = new URLSearchParams(search);
  const hasLegacy = LEGACY_KEYS.some((key) => params.has(key));

  const rawCo = params.get('co') ?? params.get('company');
  const parsedCompany = normalizeCompany(rawCo);
  const company: CompanyKey = parsedCompany ?? savedCompany;

  const rawWarehouse = params.get('kho') ?? params.get('warehouse') ?? params.get('w');
  let screen = parseScreen(params.get('trang'), rawWarehouse);

  // Ordinaire không có mục tra ARTE/Sandberg nên đưa về trang tồn kho; kiểm kho vẫn dùng cho cả hai.
  if (company === 'ordinaire' && (screen === 'arte' || screen === 'sandberg')) {
    screen = 'stock';
  }

  const sheetId = screen === 'stocktake' ? parsePositiveInt(params.get('phieu')) : null;
  const warehouse = screen === 'stock' ? cleanWarehouse(rawWarehouse) : '';
  const rawCategory = params.get('nhom') ?? params.get('category');
  const category = screen === 'stock' ? cleanCategory(rawCategory) : '';

  const rawStatus = params.get('tt');
  const status: StockStatus | '' =
    screen === 'stock' && rawStatus && VALID_STATUSES.has(rawStatus as StockStatus)
      ? (rawStatus as StockStatus)
      : '';

  const discontinued =
    screen === 'stock' && (params.get('ngung') === '1' || params.get('discontinued') === '1');

  const q = screen === 'stock' ? (params.get('q') ?? '') : '';

  const rawSeason = params.get('mua');
  const seasonOverride: SeasonMode | null =
    rawSeason === 'tet' || rawSeason === 'thuong' ? rawSeason : null;

  const state: AppUrlState = {
    company,
    screen,
    sheetId,
    warehouse,
    category,
    status,
    discontinued,
    q,
    seasonOverride,
  };

  const canonical = serializeUrlState(state);
  const normalizedCurrent = search.startsWith('?') ? search : search ? `?${search}` : '';
  const needsRewrite = hasLegacy || (normalizedCurrent !== '' && canonical !== normalizedCurrent);

  return { state, needsRewrite };
}

export function serializeUrlState(state: AppUrlState): string {
  const params = new URLSearchParams();
  const hasStockFilters =
    state.screen === 'stock' &&
    Boolean(state.warehouse || state.category || state.status || state.discontinued || state.q);

  if (state.company === 'ordinaire' || hasStockFilters) {
    params.set('co', state.company);
  }

  const screenParam = screenToParam(state.screen);
  if (
    screenParam &&
    !(state.company === 'ordinaire' && (state.screen === 'arte' || state.screen === 'sandberg'))
  ) {
    params.set('trang', screenParam);
  }

  if (state.screen === 'stocktake' && state.sheetId) {
    params.set('phieu', String(state.sheetId));
  }

  if (state.screen === 'stock') {
    if (state.warehouse) params.set('kho', state.warehouse);
    if (state.category) params.set('nhom', state.category);
    if (state.status) params.set('tt', state.status);
    if (state.discontinued) params.set('ngung', '1');
    if (state.q) params.set('q', state.q);
  }

  if (state.seasonOverride) {
    params.set('mua', state.seasonOverride);
  }

  const query = params.toString();
  return query ? `?${query}` : '';
}

export function updateBrowserUrl(state: AppUrlState, mode: 'push' | 'replace'): void {
  const nextSearch = serializeUrlState(state);
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;
  if (mode === 'push') {
    window.history.pushState(null, '', nextUrl);
  } else {
    window.history.replaceState(null, '', nextUrl);
  }
}
