import type { CompanyKey } from '../../../shared/catalog.ts';
import type { Sheet, SheetLine, SheetStatus, SheetSummary } from '../../../shared/stocktake.ts';
import type { AuditMeta } from '../db/audit.ts';

export interface UpdateLineInput {
  countedQty?: number | null;
  note?: string;
}

export interface StocktakeService {
  listSheets(): Promise<SheetSummary[]>;
  getSheet(sheetId: number): Promise<Sheet>;
  createSheet(
    input: { month: string; warehouse: string },
    actorId: number
  ): Promise<{ sheet: Sheet; created: boolean }>;
  refreshSheet(sheetId: number): Promise<Sheet>;
  updateLine(
    sheetId: number,
    productId: number,
    input: UpdateLineInput,
    actorId: number
  ): Promise<SheetLine>;
  lockSheet(sheetId: number, actorId: number, meta?: AuditMeta): Promise<SheetSummary>;
  unlockSheet(sheetId: number, actorId: number, meta?: AuditMeta): Promise<SheetSummary>;
  deleteSheet(sheetId: number, actorId: number, meta?: AuditMeta): Promise<void>;
}

export interface SummaryRow {
  [column: string]: unknown;
  id: number | string;
  month: string;
  warehouse: string;
  status: string;
  total: number | string;
  counted: number | string;
  different: number | string;
  created_by_username: string | null;
  created_at: Date | string;
  locked_by_username: string | null;
  locked_at: Date | string | null;
}

export interface LineRow {
  [column: string]: unknown;
  product_id: number | string;
  product_name: string;
  category: string | null;
  company: string | null;
  unit: string | null;
  system_qty: number | string;
  counted_qty: number | string | null;
  variance: number | string | null;
  note: string | null;
  counted_by_username: string | null;
  counted_at: Date | string | null;
}

export interface SessionMetaRow {
  [column: string]: unknown;
  id: number | string;
  month: string;
  warehouse: string;
  status: string;
}

export class StocktakeError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'StocktakeError';
    this.code = code;
    this.status = status;
  }
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function isLockedDbStatus(status: string): boolean {
  return status === 'locked' || status === 'completed';
}

export function mapSheetStatus(status: string): SheetStatus {
  return isLockedDbStatus(status) ? 'locked' : 'counting';
}

function mapCompany(raw: string | null): CompanyKey {
  return raw === 'ordinaire' ? 'ordinaire' : 'bonario';
}

export function mapSummary(row: SummaryRow): SheetSummary {
  return {
    id: Number(row.id),
    month: row.month,
    warehouse: row.warehouse,
    status: mapSheetStatus(row.status),
    total: Number(row.total),
    counted: Number(row.counted),
    different: Number(row.different),
    createdBy: row.created_by_username ?? '',
    createdAt: toIso(row.created_at) ?? new Date(0).toISOString(),
    lockedBy: row.locked_by_username ?? null,
    lockedAt: toIso(row.locked_at),
  };
}

export function mapLine(row: LineRow): SheetLine {
  return {
    productId: Number(row.product_id),
    name: row.product_name,
    category: row.category ?? '',
    company: mapCompany(row.company),
    unit: row.unit ?? '',
    systemQty: Number(row.system_qty),
    countedQty: row.counted_qty === null ? null : Number(row.counted_qty),
    difference: row.variance === null ? null : Number(row.variance),
    note: row.note ?? '',
    countedBy: row.counted_by_username ?? null,
    countedAt: toIso(row.counted_at),
  };
}
