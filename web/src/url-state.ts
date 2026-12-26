import type { CompanyKey, StockStatus } from '@shared/catalog';
import type { SeasonMode } from './theme/tet/season';

export type ScreenKey = 'stock' | 'arte' | 'sandberg';

export interface AppUrlState {
  company: CompanyKey;
  screen: ScreenKey;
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
  let screen: ScreenKey = 'stock';
  const rawScreen = params.get('trang');
  if (rawScreen === 'arte' || rawScreen === 'sandberg') {
    screen = rawScreen;
  } else if (rawWarehouse?.trim() === 'Kho ARTE') {
    screen = 'arte';
  } else if (rawWarehouse?.trim() === 'Kho Gimmersta') {
    screen = 'sandberg';
  }

  // Ordinaire không có mục tra ARTE/Sandberg nên đưa về trang tồn kho.
  if (company === 'ordinaire' && screen !== 'stock') {
    screen = 'stock';
  }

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

  // Ghi rõ co khi là Ordinaire hoặc khi có lọc để link chia sẻ không bị lệ thuộc localStorage người mở.
  if (state.company === 'ordinaire' || hasStockFilters) {
    params.set('co', state.company);
  }

  if (state.screen !== 'stock' && state.company === 'bonario') {
    params.set('trang', state.screen);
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
