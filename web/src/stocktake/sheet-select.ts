import type { CompanyKey } from '@shared/catalog';
import type { SheetLine } from '@shared/stocktake';
import { foldVietnamese, formatCategoryLabel, tokenizeQuery } from '../catalog/select';
import { getVietnamDateParts } from '../theme/tet/season';

export type LineFilter = 'all' | 'uncounted' | 'different' | 'matched';

export interface SheetLineGroup {
  category: string;
  label: string;
  counted: number;
  items: SheetLine[];
}

export interface SheetFilterQuery {
  q: string;
  filter: LineFilter;
  company: CompanyKey | '';
  /** Giữ lại món vừa đếm trong khung nhìn khi đang lọc "Chưa đếm" cho tới khi đổi lọc. */
  stickyIds?: ReadonlySet<number>;
}

export interface SheetCounts {
  total: number;
  counted: number;
  uncounted: number;
  different: number;
  matched: number;
  hasBothCompanies: boolean;
}

export type DecimalParseResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

export function formatCountInput(qty: number | null): string {
  // Không chèn dấu ngăn nghìn trong ô nhập để tránh đọc nhầm 1.234 thành 1,234.
  return qty === null ? '' : String(qty).replace('.', ',');
}

export function parseDecimalInput(raw: string): DecimalParseResult {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return { ok: true, value: null };

  let normalized = '';
  if (cleaned.includes('.') && cleaned.includes(',')) {
    // Dạng Việt Nam: dấu chấm ngăn nghìn (nhóm 3 chữ số, không mở đầu bằng 0) + dấu phẩy thập phân.
    if (!/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
      return { ok: false, error: 'Nhập số không âm hợp lệ.' };
    }
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    if (!/^\d+(,\d+)?$/.test(cleaned)) {
      return { ok: false, error: 'Nhập số không âm hợp lệ.' };
    }
    normalized = cleaned.replace(',', '.');
  } else if (cleaned.includes('.')) {
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    } else if (/^\d+\.\d+$/.test(cleaned)) {
      normalized = cleaned;
    } else {
      return { ok: false, error: 'Nhập số không âm hợp lệ.' };
    }
  } else if (/^\d+$/.test(cleaned)) {
    normalized = cleaned;
  } else {
    return { ok: false, error: 'Nhập số không âm hợp lệ.' };
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: 'Số đếm không được âm.' };
  }
  const rounded = Math.round(num * 1000) / 1000;
  return { ok: true, value: rounded };
}

export function computeDiff(countedQty: number | null, systemQty: number): number | null {
  if (countedQty === null) return null;
  const diff = Math.round((countedQty - systemQty) * 1000) / 1000;
  return Object.is(diff, -0) ? 0 : diff;
}

export function isLineDifferent(line: Pick<SheetLine, 'countedQty' | 'difference'>): boolean {
  return line.countedQty !== null && line.difference !== null && line.difference !== 0;
}

export function isLineMatched(line: Pick<SheetLine, 'countedQty' | 'difference'>): boolean {
  return line.countedQty !== null && line.difference === 0;
}

export function computeSheetCounts(lines: readonly SheetLine[]): SheetCounts {
  let counted = 0;
  let different = 0;
  let matched = 0;
  let hasBonario = false;
  let hasOrdinaire = false;

  for (const line of lines) {
    if (line.company === 'bonario') hasBonario = true;
    if (line.company === 'ordinaire') hasOrdinaire = true;
    if (line.countedQty !== null) {
      counted += 1;
      if (isLineDifferent(line)) different += 1;
      else matched += 1;
    }
  }

  return {
    total: lines.length,
    counted,
    uncounted: lines.length - counted,
    different,
    matched,
    hasBothCompanies: hasBonario && hasOrdinaire,
  };
}

export function selectSheetLines(
  lines: readonly SheetLine[],
  query: SheetFilterQuery
): SheetLine[] {
  const tokens = tokenizeQuery(query.q);
  const stickyIds = query.stickyIds;

  return lines.filter((line) => {
    if (query.company && line.company !== query.company) return false;

    if (tokens.length > 0) {
      const foldedName = foldVietnamese(line.name);
      if (!tokens.every((token) => foldedName.includes(token))) return false;
    }

    if (query.filter === 'uncounted') {
      return line.countedQty === null || Boolean(stickyIds?.has(line.productId));
    }
    if (query.filter === 'different') {
      return isLineDifferent(line);
    }
    if (query.filter === 'matched') {
      return isLineMatched(line);
    }
    return true;
  });
}

export function groupSheetLines(lines: readonly SheetLine[]): SheetLineGroup[] {
  const map = new Map<string, SheetLine[]>();
  for (const line of lines) {
    const bucket = map.get(line.category);
    if (bucket) bucket.push(line);
    else map.set(line.category, [line]);
  }
  return [...map.entries()]
    .map(([category, items]) => {
      const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
      const counted = sorted.reduce((acc, item) => acc + (item.countedQty !== null ? 1 : 0), 0);
      return {
        category,
        label: formatCategoryLabel(category),
        counted,
        items: sorted,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
}

export function getRecentMonths(
  now: Date = new Date(),
  count = 12
): Array<{ value: string; label: string }> {
  const { year, month } = getVietnamDateParts(now);
  const out: Array<{ value: string; label: string }> = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    out.push({ value: `${y}-${m}`, label: `Tháng ${m}/${y}` });
  }
  return out;
}

export function formatMonthVN(month: string): string {
  const parts = month.split('-');
  if (parts.length !== 2) return month;
  return `${parts[1]}/${parts[0]}`;
}

export function formatWarehouseHeading(warehouse: string): string {
  return /^kho\s/i.test(warehouse) ? warehouse : `Kho ${warehouse}`;
}
