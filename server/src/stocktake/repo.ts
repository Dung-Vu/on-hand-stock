import type { SheetSummary } from '../../../shared/stocktake.ts';
import type { DbQueryable } from '../db/pool.ts';
import { mapSummary, type SessionMetaRow, type SummaryRow } from './mappers.ts';

export {
  clearLineCount,
  getLineSystemQtyAt,
  getSheetLine,
  getSheetLines,
  insertSnapshotLines,
  refreshUncountedLines,
  saveLineCount,
  updateLineNoteOnly,
} from './lines-repo.ts';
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
