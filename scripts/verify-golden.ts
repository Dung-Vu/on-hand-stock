import fs from 'node:fs';
import path from 'node:path';
import type { CompanyKey, StockItem, StockStatus } from '../shared/catalog.ts';
import {
  buildCatalog,
  type RawIncomingMove,
  type RawStockQuant,
} from '../server/src/catalog/build.ts';

interface RawPayload<T> {
  success?: boolean;
  data: T;
}

interface LegacyExpectedRow {
  company: CompanyKey;
  warehouse: string;
  category: string;
  id: number;
  name: string;
  unit: string;
  onHand: number;
  available: number;
  incomingQty: number;
  incomingDate: string | null;
  lots: string[];
  discontinued: boolean;
  status: string;
}

const LOW_UNITS = new Set(['m', 'm2', 'roll', 'cuộn']);
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function convertUtcToVnDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const iso = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

// Tính độc lập hoàn toàn với build.ts để phát hiện sai lệch trong luật mới
function expectedStatus(
  onHand: number,
  available: number,
  incomingQty: number,
  unit: string
): StockStatus {
  if (onHand <= 0) return incomingQty > 0 ? 'incoming' : 'out';
  if (available <= 0) return 'held';
  if (LOW_UNITS.has(unit.trim().toLowerCase())) {
    if (onHand <= 10 || available < onHand * 0.3) return 'low';
  }
  return 'in';
}

function transformExpected(row: LegacyExpectedRow): StockItem {
  const warehouse = row.warehouse.endsWith('/Stock')
    ? row.warehouse.slice(0, -'/Stock'.length)
    : row.warehouse;
  const category = row.category.replace(/^(?:BON|ORD)\s*\/\s*/i, '');
  const onHand = Number(row.onHand.toFixed(3));
  const available = Number(row.available.toFixed(3));
  const incomingQty = Number((row.incomingQty || 0).toFixed(3));
  const incoming =
    incomingQty > 0 ? { qty: incomingQty, date: convertUtcToVnDate(row.incomingDate) } : null;

  return {
    key: `${warehouse}|${category}|${row.id}`,
    productId: row.id,
    name: row.name,
    company: row.company,
    warehouse,
    category,
    unit: row.unit,
    onHand,
    available,
    incoming,
    lots: [...row.lots].sort(),
    discontinued: row.discontinued,
    status: expectedStatus(onHand, available, incomingQty, row.unit),
  };
}

function compareItems(expected: StockItem, actual: StockItem): string[] {
  const diffs: string[] = [];
  const fields: ReadonlyArray<keyof StockItem> = [
    'key',
    'productId',
    'name',
    'company',
    'warehouse',
    'category',
    'unit',
    'onHand',
    'available',
    'incoming',
    'lots',
    'discontinued',
    'status',
  ];

  for (const field of fields) {
    const expVal = JSON.stringify(expected[field]);
    const actVal = JSON.stringify(actual[field]);
    if (expVal !== actVal) {
      diffs.push(`${field}: expected=${expVal} actual=${actVal}`);
    }
  }
  return diffs;
}

function main(): void {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Cách dùng: node scripts/verify-golden.ts <thư-mục-golden>');
    process.exit(1);
  }

  const rawStock = readJson<RawPayload<RawStockQuant[]>>(path.join(dir, 'raw-stock.json')).data;
  const rawIncoming = readJson<RawPayload<RawIncomingMove[]>>(
    path.join(dir, 'raw-incoming.json')
  ).data;
  const rawDiscontinued = readJson<RawPayload<number[]>>(
    path.join(dir, 'raw-discontinued-products.json')
  ).data;
  const legacyExpected = readJson<LegacyExpectedRow[]>(path.join(dir, 'expected.json'));

  const expectedItems = legacyExpected.map(transformExpected);
  const { items: actualItems } = buildCatalog({
    stock: rawStock,
    incoming: rawIncoming,
    discontinuedIds: new Set(rawDiscontinued),
  });

  const actualById = new Map<string, StockItem>();
  for (const item of actualItems) {
    actualById.set(`${item.company}|${item.key}`, item);
  }

  const expectedIds = new Set<string>();
  const mismatches: string[] = [];
  let matched = 0;

  for (const expected of expectedItems) {
    const composite = `${expected.company}|${expected.key}`;
    expectedIds.add(composite);
    const actual = actualById.get(composite);
    if (!actual) {
      mismatches.push(`Thiếu: ${composite}`);
      continue;
    }
    const diffs = compareItems(expected, actual);
    if (diffs.length === 0) {
      matched++;
    } else {
      mismatches.push(`Lệch ${composite}: ${diffs.join('; ')}`);
    }
  }

  for (const actual of actualItems) {
    const composite = `${actual.company}|${actual.key}`;
    if (!expectedIds.has(composite)) {
      mismatches.push(`Dư: ${composite}`);
    }
  }

  console.log(`${matched}/${expectedItems.length} khớp`);
  if (mismatches.length > 0) {
    for (const line of mismatches.slice(0, 10)) {
      console.error(line);
    }
    process.exit(1);
  }
}

main();
