import type { StockItem } from '../../../shared/catalog.ts';
import type { SheetLine, SheetSummary } from '../../../shared/stocktake.ts';
import type { DbQueryable } from '../db/pool.ts';
import {
  mapLine,
  mapSummary,
  type LineRow,
  type SessionMetaRow,
  type SummaryRow,
} from './mappers.ts';

export { isLockedDbStatus, mapSheetStatus, type SessionMetaRow } from './mappers.ts';

const SUMMARY_SELECT = `
  SELECT
    s.id, s.month, s.warehouse, s.status,
    COUNT(sl.id) AS total,
    COUNT(sl.counted_qty) AS counted,
    COUNT(*) FILTER (WHERE sl.counted_qty IS NOT NULL AND sl.counted_qty != sl.system_qty) AS different,
    cu.username AS created_by_username,
    s.created_at,
    COALESCE(lu.username, compu.username) AS locked_by_username,
    COALESCE(s.locked_at, s.completed_at) AS locked_at
  FROM stocktake_sessions s
  LEFT JOIN users cu ON s.created_by = cu.id
  LEFT JOIN users lu ON s.locked_by = lu.id
  LEFT JOIN users compu ON s.completed_by = compu.id
  LEFT JOIN stocktake_lines sl ON sl.session_id = s.id
`;

const LINE_SELECT = `
  SELECT
    sl.product_id, sl.product_name, sl.category, sl.company, sl.unit,
    sl.system_qty, sl.counted_qty, sl.variance, sl.note,
    u.username AS counted_by_username, sl.counted_at
  FROM stocktake_lines sl
  LEFT JOIN users u ON sl.counted_by = u.id
`;

export async function listSheetSummaries(q: DbQueryable): Promise<SheetSummary[]> {
  const res = await q.query<SummaryRow>(
    `${SUMMARY_SELECT}
     GROUP BY s.id, cu.username, lu.username, compu.username
     ORDER BY s.month DESC, s.created_at DESC, s.id DESC`
  );
  return res.rows.map(mapSummary);
}

export async function getSheetSummary(q: DbQueryable, sheetId: number): Promise<SheetSummary | null> {
  const res = await q.query<SummaryRow>(
    `${SUMMARY_SELECT}
     WHERE s.id = $1
     GROUP BY s.id, cu.username, lu.username, compu.username`,
    [sheetId]
  );
  return res.rows[0] ? mapSummary(res.rows[0]) : null;
}

export async function getSheetSummaryByMonthWarehouse(
  q: DbQueryable,
  month: string,
  warehouse: string
): Promise<SheetSummary | null> {
  const res = await q.query<SummaryRow>(
    `${SUMMARY_SELECT}
     WHERE s.month = $1 AND s.warehouse = $2
     GROUP BY s.id, cu.username, lu.username, compu.username`,
    [month, warehouse]
  );
  return res.rows[0] ? mapSummary(res.rows[0]) : null;
}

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

export async function getSessionMeta(q: DbQueryable, sheetId: number): Promise<SessionMetaRow | null> {
  const res = await q.query<SessionMetaRow>(
    `SELECT id, month, warehouse, status FROM stocktake_sessions WHERE id = $1`,
    [sheetId]
  );
  return res.rows[0] ?? null;
}

export async function lockSessionRow(
  q: DbQueryable,
  sheetId: number,
  mode: 'share' | 'update'
): Promise<SessionMetaRow | null> {
  const clause = mode === 'update' ? 'FOR UPDATE' : 'FOR SHARE';
  const res = await q.query<SessionMetaRow>(
    `SELECT id, month, warehouse, status FROM stocktake_sessions WHERE id = $1 ${clause}`,
    [sheetId]
  );
  return res.rows[0] ?? null;
}

export async function insertSessionIfAbsent(
  q: DbQueryable,
  input: { month: string; warehouse: string; createdBy: number }
): Promise<number | null> {
  const res = await q.query<{ id: number }>(
    `INSERT INTO stocktake_sessions (month, warehouse, created_by, status)
     VALUES ($1, $2, $3, 'in_progress')
     ON CONFLICT (month, warehouse) DO NOTHING
     RETURNING id`,
    [input.month, input.warehouse, input.createdBy]
  );
  return res.rows[0] ? Number(res.rows[0].id) : null;
}

export async function insertSnapshotLines(
  q: DbQueryable,
  sessionId: number,
  items: readonly StockItem[]
): Promise<void> {
  const seen = new Set<number>();
  for (const item of items) {
    if (seen.has(item.productId)) continue;
    seen.add(item.productId);
    await q.query(
      `INSERT INTO stocktake_lines (session_id, product_id, product_name, company, category, unit, system_qty)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (session_id, product_id) DO NOTHING`,
      [sessionId, item.productId, item.name, item.company, item.category, item.unit, item.onHand]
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
    countedQty: number;
    note?: string;
    countedBy: number;
  }
): Promise<boolean> {
  if (input.systemQty !== undefined) {
    const res = await q.query(
      `UPDATE stocktake_lines
       SET system_qty = $3, counted_qty = $4, counted_by = $5, counted_at = NOW(),
           note = COALESCE($6, note), updated_at = NOW()
       WHERE session_id = $1 AND product_id = $2`,
      [input.sheetId, input.productId, input.systemQty, input.countedQty, input.countedBy, input.note ?? null]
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

export async function setSessionLocked(
  q: DbQueryable,
  sheetId: number,
  actorId: number
): Promise<boolean> {
  const res = await q.query(
    `UPDATE stocktake_sessions
     SET status = 'locked', locked_at = NOW(), locked_by = $2, updated_at = NOW()
     WHERE id = $1 AND status IN ('draft', 'in_progress')`,
    [sheetId, actorId]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function setSessionUnlocked(q: DbQueryable, sheetId: number): Promise<boolean> {
  const res = await q.query(
    `UPDATE stocktake_sessions
     SET status = 'in_progress', locked_at = NULL, locked_by = NULL,
         completed_at = NULL, completed_by = NULL, updated_at = NOW()
     WHERE id = $1 AND status IN ('locked', 'completed')`,
    [sheetId]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function deleteSession(
  q: DbQueryable,
  sheetId: number
): Promise<{ id: number; month: string; warehouse: string } | null> {
  const res = await q.query<{ id: number; month: string; warehouse: string }>(
    `DELETE FROM stocktake_sessions WHERE id = $1 RETURNING id, month, warehouse`,
    [sheetId]
  );
  const row = res.rows[0];
  return row ? { id: Number(row.id), month: row.month, warehouse: row.warehouse } : null;
}
