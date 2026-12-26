import type { StockItem } from '../../../shared/catalog.ts';

export type OdooTuple = readonly [number, string];
export type OdooMany2One = OdooTuple | false | null | undefined;

export interface RawStockQuant {
  id?: number;
  product_id: OdooTuple | number;
  location_id: OdooTuple | number;
  quantity?: number;
  available_quantity?: number;
  lot_id?: OdooMany2One | number;
  product_categ_id?: OdooMany2One | number;
  product_uom_id?: OdooMany2One | number;
  product_company_id?: number | null;
  product_company_name?: string | null;
  product_company_unknown?: boolean;
  company_name?: string | null;
  company_id?: OdooMany2One;
}

export interface RawIncomingMove {
  product_id: OdooTuple | number;
  incoming_qty?: number;
  incoming_date?: string | null;
  product_uom?: OdooMany2One | number;
  product_company_id?: number | null;
  product_company_name?: string | null;
  product_company_unknown?: boolean;
  company_name?: string | null;
  company_id?: OdooMany2One;
}

export interface RawCatalogInput {
  stock: readonly RawStockQuant[];
  incoming: readonly RawIncomingMove[];
  discontinuedIds: ReadonlySet<number> | readonly number[];
}

export interface BuildCatalogResult {
  items: StockItem[];
  /** Hàng trưng bày, phôi và đồ dùng showroom: không hiện, không vào phiếu mới; chỉ để phiếu kiểm kho đã có món đó tra đúng tồn */
  displayOnlyItems: StockItem[];
  unmatchedCount: number;
}

export interface NormalizedRow {
  productId: number;
  productName: string;
  locationId: number | string;
  quantity: number;
  availableQuantity: number;
  incomingQty: number;
  incomingDate: string | null;
  lotName: string | null;
  rawCategory: string;
  unit: string;
  companyName: string;
  companyUnknown: boolean;
}

export function tupleId(value: OdooTuple | number): number {
  return typeof value === 'number' ? value : value[0];
}

export function tupleName(value: OdooMany2One | number, fallback: string): string {
  if (typeof value === 'object' && value !== null) {
    return value[1] || fallback;
  }
  return fallback;
}

export function extractCompanyName(record: {
  product_company_name?: string | null;
  company_name?: string | null;
  company_id?: OdooMany2One;
}): string {
  const companyTupleName =
    typeof record.company_id === 'object' && record.company_id !== null ? record.company_id[1] : '';
  return String(record.product_company_name || record.company_name || companyTupleName || '').trim();
}
