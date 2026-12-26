import type { CompanyKey, StockStatus } from '../../../shared/catalog.ts';

export const WAREHOUSE_LOCATION_IDS = [
  165, 328, 173, 157, 261, 20, 269, 219, 277, 195, 285, 217, 324, 184, 325,
] as const;

export const INCOMING_LOCATION_IDS = [8, 244] as const;
export const FABRIC_LOCATION_IDS: ReadonlySet<number> = new Set([217, 324, 184, 325]);

export const WAREHOUSE_MAP: Readonly<Record<string, string>> = {
  '165': 'BONAP/Stock',
  '328': 'O-BAP/Stock',
  '173': 'ACENB/Stock',
  '157': 'ORDAP/Stock',
  '261': 'ORDAP/Stock',
  '20': 'ORDHL/Stock',
  '269': 'ORDHL/Stock',
  '219': 'ORDHY/Stock',
  '277': 'ORDHY/Stock',
  '195': 'ORDST/Stock',
  '285': 'ORDST/Stock',
  '217': 'Kho Vải',
  '324': 'Kho Vải',
  '184': 'Kho Vải',
  '325': 'Kho Vải',
  '8': 'Kho Vải',
  '244': 'Kho Vải',
  Incomming: 'Kho Vải',
};

// Hàng không bán: Odoo không có cờ hay nhãn nào phân biệt được với hàng bán, nên phải kê ở đây.
// Nhóm gốc chỉ chứa hàng trưng bày.
const DISPLAY_ONLY_ROOT_CATEGORIES = new Set(['VB']);
// Phôi, khung, chân bàn, vỏ sofa: chỉ bán khi đã ráp thành phẩm.
const PART_CATEGORIES = new Set(['ORD / NVL / RESSUB']);
// Khung ghế có bán lẻ dù nằm trong nhóm phôi.
const SOLD_PART_IDS: ReadonlySet<number> = new Set([167868]);
// Món lẻ nằm chung nhóm với hàng bán: nệm và khung giường trưng bày, đồ dùng showroom, hàng mẫu.
const DISPLAY_ONLY_PRODUCT_IDS: ReadonlySet<number> = new Set([
  191345, 191358, 191369, 191394, 192962, 192963, 192964, 168432, 168677,
]);

const HIDDEN_CATEGORIES = new Set(['BON', 'REM', 'PHUKIEN']);
const BONAP_VISIBLE_CATEGORIES = new Set([
  'BON / GDT / JP',
  'BON / GDT / LM',
  'BON / GDT / ROLL',
  'BON / GDT / MURALS - CLOTH',
  'BON / NVL / VAISOFA',
  'BON / REM / TPREM',
]);
const FABRIC_VISIBLE_CATEGORIES = new Set(['BON / NVL / VAISOFA']);

interface CompanyRule {
  key: CompanyKey;
  aliases: readonly string[];
  categoryPrefixes: readonly string[];
  productPrefixes: readonly string[];
  productTokens: readonly string[];
}

const COMPANY_RULES: readonly CompanyRule[] = [
  {
    key: 'bonario',
    aliases: ['bonario'],
    categoryPrefixes: ['BON'],
    productPrefixes: ['BON-', '[BON-'],
    productTokens: ['BONARIO'],
  },
  {
    key: 'ordinaire',
    aliases: ['ordinaire'],
    categoryPrefixes: ['ORD'],
    productPrefixes: ['ORD-', '[ORD-'],
    productTokens: ['ORDINAIRE'],
  },
];

const KNOWN_COMPANY_CATEGORY_PREFIXES = new Set(
  COMPANY_RULES.flatMap(rule => rule.categoryPrefixes)
);

const LOW_STOCK_UNITS = new Set(['m', 'm2', 'roll', 'cuộn']);
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function resolveRawWarehouseName(locationId: number | string): string {
  return WAREHOUSE_MAP[String(locationId)] ?? `Kho ${locationId}`;
}

export function formatWarehouseName(rawWarehouseName: string): string {
  return rawWarehouseName.endsWith('/Stock')
    ? rawWarehouseName.slice(0, -'/Stock'.length)
    : rawWarehouseName;
}

export function normalizeCategoryName(categoryName = ''): string {
  return categoryName
    .split('/')
    .map(segment => segment.trim().toUpperCase())
    .join(' / ');
}

export function formatCategoryName(rawCategoryName: string): string {
  return rawCategoryName.replace(/^(?:BON|ORD)\s*\/\s*/i, '');
}

export function isFabricProductName(productName: string): boolean {
  return productName.includes('F-SF') || productName.includes('F-ORD');
}

export function shouldHideProduct(productName: string, rawWarehouseName: string): boolean {
  if (productName.includes('F-Khăn tay (Mẫu)')) {
    return true;
  }

  if (rawWarehouseName === 'ACENB/Stock') {
    const upper = productName.toUpperCase().trim();
    if (upper.startsWith('F-DACINCO') || upper.startsWith('[F-DACINCO')) {
      return true;
    }
  }

  if (rawWarehouseName === 'Kho Vải' && !isFabricProductName(productName)) {
    return true;
  }

  return false;
}

export function isDisplayOnly(productId: number, rawCategoryName: string): boolean {
  if (DISPLAY_ONLY_PRODUCT_IDS.has(productId)) return true;
  const category = normalizeCategoryName(rawCategoryName);
  if (PART_CATEGORIES.has(category)) return !SOLD_PART_IDS.has(productId);
  return DISPLAY_ONLY_ROOT_CATEGORIES.has(category.split(' / ')[0] ?? '');
}

export function shouldHideCategory(rawCategoryName: string, rawWarehouseName: string): boolean {
  const lower = rawCategoryName.toLowerCase();
  if (lower.startsWith('all') || lower.startsWith('rev')) {
    return true;
  }

  // ACENB không ẩn theo nhóm để tránh mất toàn bộ vải ở BON / NVL / VAIREM
  if (rawWarehouseName === 'ACENB/Stock') {
    return false;
  }

  const normalized = normalizeCategoryName(rawCategoryName);
  if (rawWarehouseName === 'BONAP/Stock' && BONAP_VISIBLE_CATEGORIES.has(normalized)) {
    return false;
  }

  if (rawWarehouseName === 'Kho Vải' && FABRIC_VISIBLE_CATEGORIES.has(normalized)) {
    return false;
  }

  return normalized.split(' / ').some(segment => HIDDEN_CATEGORIES.has(segment));
}

export function matchesCompany(
  input: { rawCategory: string; productName: string; companyName: string },
  companyKey: CompanyKey
): boolean {
  const company = COMPANY_RULES.find(item => item.key === companyKey);
  if (!company) return false;

  const categoryPrefix = normalizeCategoryName(input.rawCategory).split(' / ')[0] ?? '';
  if (KNOWN_COMPANY_CATEGORY_PREFIXES.has(categoryPrefix)) {
    return company.categoryPrefixes.includes(categoryPrefix);
  }

  const nameUpper = input.productName.trim().toUpperCase();
  const hasPrefix = company.productPrefixes.some(prefix => nameUpper.startsWith(prefix));
  const hasToken = company.productTokens.some(token => nameUpper.includes(token));
  if (hasPrefix || hasToken) return true;

  const matchesOther = COMPANY_RULES.filter(item => item.key !== company.key).some(
    item =>
      item.productPrefixes.some(prefix => nameUpper.startsWith(prefix)) ||
      item.productTokens.some(token => nameUpper.includes(token))
  );
  if (matchesOther) return false;

  const normalizedCompany = input.companyName.trim().toLowerCase();
  if (!normalizedCompany) return false;

  return company.aliases.some(alias => normalizedCompany.includes(alias));
}

export function matchCompanies(input: {
  rawCategory: string;
  productName: string;
  companyName: string;
  companyUnknown?: boolean;
}): CompanyKey[] {
  const matched: CompanyKey[] = [];
  for (const rule of COMPANY_RULES) {
    if (matchesCompany(input, rule.key)) {
      matched.push(rule.key);
    }
  }
  // Hàng không có bất kỳ dấu hiệu công ty nào (khi Odoo trả bình thường) mặc định về Bonario
  if (matched.length === 0 && !input.companyUnknown && input.companyName.trim() === '') {
    return ['bonario'];
  }
  return matched;
}

/**
 * Đổi thời gian UTC từ Odoo sang ngày YYYY-MM-DD theo múi giờ Việt Nam (+7).
 */
export function toVietnamDate(rawDate: string | null | undefined): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  // Odoo trả datetime dạng "YYYY-MM-DD HH:mm:ss" không kèm hậu tố múi giờ nhưng thực tế là UTC
  const isoCandidate = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;

  const ms = Date.parse(isoCandidate);
  if (Number.isNaN(ms)) return null;

  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function computeStockStatus(
  onHand: number,
  available: number,
  incomingQty: number,
  unit: string
): StockStatus {
  if (onHand <= 0) {
    return incomingQty > 0 ? 'incoming' : 'out';
  }
  if (available <= 0) {
    return 'held';
  }
  if (LOW_STOCK_UNITS.has(unit.trim().toLowerCase())) {
    if (onHand <= 10 || available < onHand * 0.3) {
      return 'low';
    }
  }
  return 'in';
}
