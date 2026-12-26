import type { CompanyKey, StockItem, StockStatus } from '@shared/catalog';
import { formatCategoryLabel } from './category-labels';

export { formatCategoryLabel };

export const STATUS_ORDER: readonly StockStatus[] = ['in', 'low', 'held', 'incoming', 'out'];

export const STATUS_LABELS: Record<StockStatus, string> = {
  in: 'Còn hàng',
  low: 'Sắp hết',
  held: 'Đã giữ hết',
  incoming: 'Đang về',
  out: 'Hết hàng',
};

export interface CatalogQuery {
  company: CompanyKey;
  warehouse: string;
  category: string;
  status: StockStatus | '';
  discontinued: boolean;
  q: string;
}

export interface WarehouseOption {
  name: string;
  count: number;
}

export interface CategoryOption {
  name: string;
  label: string;
  count: number;
}

export interface StatusOption {
  status: StockStatus;
  label: string;
  count: number;
}

export interface StockGroup {
  category: string;
  label: string;
  items: StockItem[];
}

export interface VisibleColumns {
  warehouse: boolean;
  lot: boolean;
  incoming: boolean;
}

export interface CatalogSelection {
  companyTotal: number;
  warehouses: WarehouseOption[];
  categories: CategoryOption[];
  categoryTotal: number;
  statusCounts: StatusOption[];
  statusTotal: number;
  discontinuedCount: number;
  groups: StockGroup[];
  visibleItems: StockItem[];
  columns: VisibleColumns;
  otherWarehouseMatches: number;
}

const numberFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const searchKeyCache = new WeakMap<StockItem, string>();

export function foldVietnamese(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

export function tokenizeQuery(q: string): string[] {
  const folded = foldVietnamese(q).trim();
  return folded ? folded.split(/\s+/) : [];
}

function getSearchHaystack(item: StockItem): string {
  const cached = searchKeyCache.get(item);
  if (cached !== undefined) return cached;
  const built =
    item.lots.length > 0
      ? `${foldVietnamese(item.name)} ${foldVietnamese(item.lots.join(' '))}`
      : foldVietnamese(item.name);
  searchKeyCache.set(item, built);
  return built;
}

export function matchesSearch(item: StockItem, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const haystack = getSearchHaystack(item);
  return tokens.every((token) => haystack.includes(token));
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function heldQty(item: StockItem): number {
  const diff = item.onHand - item.available;
  return diff > 0 ? Number(diff.toFixed(2)) : 0;
}

export function formatLotsCell(lots: readonly string[]): string {
  if (lots.length === 0) return '';
  if (lots.length === 1) return lots[0] ?? '';
  return `${lots.length} lô`;
}

function compareWarehouses(a: string, b: string): number {
  const fabricOrder = Number(a === 'Kho Vải') - Number(b === 'Kho Vải');
  return fabricOrder || a.localeCompare(b, 'vi');
}

function compareStock(a: StockItem, b: StockItem): number {
  return (
    b.available - a.available ||
    b.onHand - a.onHand ||
    a.name.localeCompare(b.name, 'vi') ||
    compareWarehouses(a.warehouse, b.warehouse)
  );
}

// Ngày dạng ISO nên so chuỗi là đủ; chưa rõ ngày thì đẩy xuống cuối.
function compareArrival(a: StockItem, b: StockItem): number {
  const left = a.incoming?.date || '9999';
  const right = b.incoming?.date || '9999';
  return left.localeCompare(right) || compareStock(a, b);
}

// Các kho của cùng một món phải nằm liền nhau; thứ tự giữa các món lấy theo dòng đứng đầu của món.
function sortByProduct(
  items: readonly StockItem[],
  compare: (a: StockItem, b: StockItem) => number
): StockItem[] {
  const products = new Map<number, [StockItem, ...StockItem[]]>();
  for (const item of items) {
    const rows = products.get(item.productId);
    if (rows) rows.push(item);
    else products.set(item.productId, [item]);
  }
  const sorted = [...products.values()];
  for (const rows of sorted) rows.sort(compare);
  return sorted.sort((a, b) => compare(a[0], b[0])).flat();
}

export function selectCatalog(
  allItems: readonly StockItem[],
  query: CatalogQuery
): CatalogSelection {
  const companyItems = allItems.filter((item) => item.company === query.company);

  const warehouseCounts = new Map<string, number>();
  for (const item of companyItems) {
    warehouseCounts.set(item.warehouse, (warehouseCounts.get(item.warehouse) ?? 0) + 1);
  }
  const warehouses: WarehouseOption[] = [...warehouseCounts.entries()]
    .sort((a, b) => compareWarehouses(a[0], b[0]))
    .map(([name, count]) => ({ name, count }));

  const tokens = tokenizeQuery(query.q);
  const warehouseItems = query.warehouse
    ? companyItems.filter((item) => item.warehouse === query.warehouse)
    : companyItems;

  const searched = warehouseItems.filter((item) => matchesSearch(item, tokens));

  // Đếm nhóm hàng theo kết quả sau tìm kiếm, tình trạng và ngưng sản xuất (trừ lọc nhóm) để đổi nhóm tự do.
  const forCategories = searched.filter(
    (item) =>
      (!query.status || item.status === query.status) && (!query.discontinued || item.discontinued)
  );
  const categoryMap = new Map<string, number>();
  for (const item of forCategories) {
    categoryMap.set(item.category, (categoryMap.get(item.category) ?? 0) + 1);
  }
  const categories: CategoryOption[] = [...categoryMap.entries()]
    .map(([name, count]) => ({ name, label: formatCategoryLabel(name), count }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));

  // Đếm tình trạng theo kết quả sau tìm kiếm, nhóm hàng và ngưng sản xuất (trừ lọc tình trạng).
  const forStatuses = searched.filter(
    (item) =>
      (!query.category || item.category === query.category) &&
      (!query.discontinued || item.discontinued)
  );
  const statusMap = new Map<StockStatus, number>();
  for (const item of forStatuses) {
    statusMap.set(item.status, (statusMap.get(item.status) ?? 0) + 1);
  }
  const statusCounts: StatusOption[] = STATUS_ORDER.flatMap((status) => {
    const count = statusMap.get(status) ?? 0;
    // "Còn hàng" luôn hiện để thanh lọc không nhảy chỗ khi về 0.
    return count > 0 || status === 'in' ? [{ status, label: STATUS_LABELS[status], count }] : [];
  });

  // Đếm hàng ngưng sản xuất theo kho, tìm kiếm, nhóm và tình trạng hiện tại.
  const forDiscontinued = searched.filter(
    (item) =>
      (!query.category || item.category === query.category) &&
      (!query.status || item.status === query.status)
  );
  const discontinuedCount = forDiscontinued.reduce(
    (sum, item) => sum + (item.discontinued ? 1 : 0),
    0
  );

  const filtered = forDiscontinued.filter((item) => !query.discontinued || item.discontinued);

  const groupedMap = new Map<string, StockItem[]>();
  for (const item of filtered) {
    const bucket = groupedMap.get(item.category);
    if (bucket) {
      bucket.push(item);
    } else {
      groupedMap.set(item.category, [item]);
    }
  }

  const groups: StockGroup[] = [...groupedMap.entries()]
    .map(([category, items]) => ({
      category,
      label: formatCategoryLabel(category),
      items: sortByProduct(items, query.status === 'incoming' ? compareArrival : compareStock),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));

  const visibleItems = groups.flatMap((group) => group.items);

  let otherWarehouseMatches = 0;
  if (query.warehouse && visibleItems.length === 0 && tokens.length > 0) {
    for (const item of companyItems) {
      if (
        item.warehouse !== query.warehouse &&
        matchesSearch(item, tokens) &&
        (!query.discontinued || item.discontinued)
      ) {
        otherWarehouseMatches += 1;
      }
    }
  }

  return {
    companyTotal: companyItems.length,
    warehouses,
    categories,
    categoryTotal: forCategories.length,
    statusCounts,
    statusTotal: forStatuses.length,
    discontinuedCount,
    groups,
    visibleItems,
    columns: {
      warehouse: query.warehouse === '',
      lot: query.warehouse === 'Kho Vải',
      incoming: query.status === 'incoming',
    },
    otherWarehouseMatches,
  };
}

export function findOtherWarehouses(
  allItems: readonly StockItem[],
  current: StockItem
): StockItem[] {
  return allItems
    .filter(
      (item) =>
        item.company === current.company &&
        item.productId === current.productId &&
        item.key !== current.key
    )
    .sort((a, b) => compareWarehouses(a.warehouse, b.warehouse));
}
