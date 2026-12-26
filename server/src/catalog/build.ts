import type { StockItem } from '../../../shared/catalog.ts';
import { buildIncomingRows } from './incoming.ts';
import {
  computeStockStatus,
  formatCategoryName,
  formatWarehouseName,
  isDisplayOnly,
  matchCompanies,
  resolveRawWarehouseName,
  shouldHideCategory,
  shouldHideProduct,
} from './rules.ts';
import {
  extractCompanyName,
  tupleId,
  tupleName,
  type BuildCatalogResult,
  type NormalizedRow,
  type RawCatalogInput,
  type RawStockQuant,
} from './types.ts';

export type {
  BuildCatalogResult,
  OdooMany2One,
  OdooTuple,
  RawCatalogInput,
  RawIncomingMove,
  RawStockQuant,
} from './types.ts';

interface GroupedProduct {
  productId: number;
  productName: string;
  rawWarehouse: string;
  rawCategory: string;
  quantity: number;
  availableQuantity: number;
  incomingQty: number;
  incomingDate: string | null;
  lots: Set<string>;
  unit: string;
  companyName: string;
  companyUnknown: boolean;
  discontinued: boolean;
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

function normalizeStockRows(stock: readonly RawStockQuant[]): NormalizedRow[] {
  return stock.map(item => {
    const productId = tupleId(item.product_id);
    const productName =
      typeof item.product_id === 'number'
        ? String(item.product_id)
        : item.product_id[1] || `Sản phẩm ID: ${productId}`;
    const locationId = tupleId(item.location_id);
    const rawCategory = item.product_categ_id
      ? tupleName(item.product_categ_id, 'Chưa phân loại')
      : 'Uncategorized';
    const unit = tupleName(item.product_uom_id, '');
    const lotName =
      typeof item.lot_id === 'object' && item.lot_id !== null && item.lot_id[1]
        ? item.lot_id[1]
        : null;

    return {
      productId,
      productName,
      locationId,
      quantity: item.quantity || 0,
      availableQuantity: item.available_quantity || 0,
      incomingQty: 0,
      incomingDate: null,
      lotName,
      rawCategory,
      unit,
      companyName: extractCompanyName(item),
      companyUnknown: Boolean(item.product_company_unknown),
    };
  });
}

export function buildCatalog(input: RawCatalogInput): BuildCatalogResult {
  const discontinuedSet =
    input.discontinuedIds instanceof Set ? input.discontinuedIds : new Set(input.discontinuedIds);

  const stockRows = normalizeStockRows(input.stock);
  const allRows = [...stockRows, ...buildIncomingRows(input.incoming, stockRows)];

  const grouped = new Map<string, GroupedProduct>();

  for (const row of allRows) {
    const rawWarehouse = resolveRawWarehouseName(row.locationId);
    if (shouldHideProduct(row.productName, rawWarehouse)) continue;
    if (shouldHideCategory(row.rawCategory, rawWarehouse)) continue;

    const groupKey = `${rawWarehouse}|${row.rawCategory}|${row.productId}`;
    let product = grouped.get(groupKey);
    if (!product) {
      product = {
        productId: row.productId,
        productName: row.productName,
        rawWarehouse,
        rawCategory: row.rawCategory,
        quantity: 0,
        availableQuantity: 0,
        incomingQty: 0,
        incomingDate: null,
        lots: new Set<string>(),
        unit: row.unit,
        companyName: row.companyName,
        companyUnknown: row.companyUnknown,
        discontinued: discontinuedSet.has(row.productId),
      };
      grouped.set(groupKey, product);
    }

    product.quantity += row.quantity;
    product.availableQuantity += row.availableQuantity;

    if (row.incomingQty !== 0 && row.incomingDate) {
      if (!product.incomingDate || row.incomingDate < product.incomingDate) {
        product.incomingQty = row.incomingQty;
        product.incomingDate = row.incomingDate;
      } else if (row.incomingDate === product.incomingDate) {
        product.incomingQty += row.incomingQty;
      }
    }

    if (row.lotName) {
      product.lots.add(row.lotName);
    }
  }

  const items: StockItem[] = [];
  const displayOnlyItems: StockItem[] = [];
  let unmatchedCount = 0;

  for (const product of grouped.values()) {
    const companies = matchCompanies({
      rawCategory: product.rawCategory,
      productName: product.productName,
      companyName: product.companyName,
      companyUnknown: product.companyUnknown,
    });

    if (companies.length === 0) {
      unmatchedCount++;
      continue;
    }

    const warehouse = formatWarehouseName(product.rawWarehouse);
    const category = formatCategoryName(product.rawCategory);
    const onHand = round3(product.quantity);
    const available = round3(product.availableQuantity);
    const incomingQty = round3(product.incomingQty);
    const incoming = incomingQty > 0 ? { qty: incomingQty, date: product.incomingDate } : null;
    const lots = Array.from(product.lots).sort();
    const status = computeStockStatus(onHand, available, incomingQty, product.unit);

    const target = isDisplayOnly(product.productId, product.rawCategory) ? displayOnlyItems : items;

    for (const company of companies) {
      target.push({
        key: `${warehouse}|${category}|${product.productId}`,
        productId: product.productId,
        name: product.productName,
        company,
        warehouse,
        category,
        unit: product.unit,
        onHand,
        available,
        incoming,
        lots,
        discontinued: product.discontinued,
        status,
      });
    }
  }

  items.sort(
    (a, b) =>
      `${a.company}${a.warehouse}${a.category}`.localeCompare(
        `${b.company}${b.warehouse}${b.category}`
      ) || a.productId - b.productId
  );

  return { items, displayOnlyItems, unmatchedCount };
}
