import type { StockItem } from '../../../shared/catalog.ts';
import type { SheetLine } from '../../../shared/stocktake.ts';
import type { DbQueryable } from '../db/pool.ts';
import { mapLine, type LineRow } from './mappers.ts';

const LINE_SELECT = `
  SELECT
    sl.product_id, sl.product_name, sl.category, sl.company, sl.unit,
    sl.system_qty, sl.counted_qty, sl.variance, sl.note,
    u.username AS counted_by_username, sl.counted_at
  FROM stocktake_lines sl
  LEFT JOIN users u ON sl.counted_by = u.id
`;

export async function getSheetLines(q: DbQueryable, sheetId: number): Promise<SheetLine[]> {
  const res = await q.query<LineRow>(
    `${LINE_SELECT} WHERE sl.session_id = $1 ORDER BY sl.product_name ASC, sl.product_id ASC`,
    [sheetId]
  );
  return res.rows.map(mapLine);
}

export async function getSheetLine(
  q: DbQueryable,
  sheetId: number,
  productId: number
): Promise<SheetLine | null> {
  const res = await q.query<LineRow>(
    `${LINE_SELECT} WHERE sl.session_id = $1 AND sl.product_id = $2`,
    [sheetId, productId]
  );
  return res.rows[0] ? mapLine(res.rows[0]) : null;
}

export async function getLineSystemQtyAt(
  q: DbQueryable,
  sheetId: number,
  productId: number
): Promise<string | null> {
  const res = await q.query<{ system_qty_at: Date | string | null }>(
    `SELECT COALESCE(system_qty_updated_at, counted_at, created_at) AS system_qty_at
     FROM stocktake_lines
     WHERE session_id = $1 AND product_id = $2`,
    [sheetId, productId]
  );
  const raw = res.rows[0]?.system_qty_at;
  if (!raw) return null;
  return raw instanceof Date ? raw.toISOString() : new Date(raw).toISOString();
}

export async function insertSnapshotLines(
  q: DbQueryable,
  sessionId: number,
  items: readonly StockItem[],
  fetchedAt?: string
): Promise<void> {
  const seen = new Set<number>();
  for (const item of items) {
    if (seen.has(item.productId)) continue;
    seen.add(item.productId);
    await q.query(
      `INSERT INTO stocktake_lines
         (session_id, product_id, product_name, company, category, unit, system_qty, system_qty_updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()))
       ON CONFLICT (session_id, product_id) DO NOTHING`,
      [
        sessionId,
        item.productId,
        item.name,
        item.company,
        item.category,
        item.unit,
        item.onHand,
        fetchedAt ?? null,
      ]
    );
  }
}

export async function updateLineNoteOnly(
  q: DbQueryable,
  sheetId: number,
  productId: number,
  note: string
): Promise<boolean> {
  const res = await q.query(
    `UPDATE stocktake_lines SET note = $3, updated_at = NOW() WHERE session_id = $1 AND product_id = $2`,
    [sheetId, productId, note]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function clearLineCount(
  q: DbQueryable,
  sheetId: number,
  productId: number,
  note?: string
): Promise<boolean> {
  const res = await q.query(
    `UPDATE stocktake_lines
     SET counted_qty = NULL, counted_by = NULL, counted_at = NULL,
         note = COALESCE($3, note), updated_at = NOW()
     WHERE session_id = $1 AND product_id = $2`,
    [sheetId, productId, note ?? null]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function saveLineCount(
  q: DbQueryable,
  input: {
    sheetId: number;
    productId: number;
    systemQty?: number;
    systemQtyAt?: string;
    countedQty: number;
    note?: string;
    countedBy: number;
  }
): Promise<boolean> {
  if (input.systemQty !== undefined) {
    const res = await q.query(
      `UPDATE stocktake_lines
       SET system_qty = $3, system_qty_updated_at = COALESCE($7::timestamptz, NOW()),
           counted_qty = $4, counted_by = $5, counted_at = NOW(),
           note = COALESCE($6, note), updated_at = NOW()
       WHERE session_id = $1 AND product_id = $2`,
      [
        input.sheetId,
        input.productId,
        input.systemQty,
        input.countedQty,
        input.countedBy,
        input.note ?? null,
        input.systemQtyAt ?? null,
      ]
    );
    return (res.rowCount ?? 0) > 0;
  }

  const res = await q.query(
    `UPDATE stocktake_lines
     SET counted_qty = $3, counted_by = $4, counted_at = NOW(),
         note = COALESCE($5, note), updated_at = NOW()
     WHERE session_id = $1 AND product_id = $2`,
    [input.sheetId, input.productId, input.countedQty, input.countedBy, input.note ?? null]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function refreshUncountedLines(
  q: DbQueryable,
  sessionId: number,
  qtyByProduct: ReadonlyMap<number, number>,
  fetchedAt: string
): Promise<void> {
  const uncounted = await q.query<{ product_id: number | string }>(
    `SELECT product_id FROM stocktake_lines WHERE session_id = $1 AND counted_qty IS NULL`,
    [sessionId]
  );
  for (const row of uncounted.rows) {
    const productId = Number(row.product_id);
    const nextQty = qtyByProduct.get(productId) ?? 0;
    // Giữ điều kiện counted_qty IS NULL ngay trong câu UPDATE để không ghi đè món vừa được đếm song song
    await q.query(
      `UPDATE stocktake_lines
       SET system_qty = $3, system_qty_updated_at = $4::timestamptz, updated_at = NOW()
       WHERE session_id = $1 AND product_id = $2 AND counted_qty IS NULL`,
      [sessionId, productId, nextQty, fetchedAt]
    );
  }
}
