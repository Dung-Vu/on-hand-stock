import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { runMigrations } from './migrate.ts';
import { createTestDb } from './pglite-helper.ts';

const LEGACY_INIT_URL = new URL('./fixtures/legacy-init.sql', import.meta.url);

describe('schema migration', () => {
  it('chạy schema.sql hai lần liên tiếp không lỗi trên DB trống', async () => {
    const db = await createTestDb();
    try {
      await runMigrations(db);
      await runMigrations(db);

      const cols = await db.query<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND (
             (table_name = 'users' AND column_name = 'token_version')
             OR (table_name = 'stocktake_lines' AND column_name IN ('company', 'category', 'unit', 'counted_at'))
           )
         ORDER BY table_name, column_name`
      );

      expect(cols.rows).toEqual([
        { table_name: 'stocktake_lines', column_name: 'category' },
        { table_name: 'stocktake_lines', column_name: 'company' },
        { table_name: 'stocktake_lines', column_name: 'counted_at' },
        { table_name: 'stocktake_lines', column_name: 'unit' },
        { table_name: 'users', column_name: 'token_version' },
      ]);
    } finally {
      await db.close();
    }
  });

  it('nâng cấp an toàn trên lược đồ prod cũ (legacy-init.sql) và giữ nguyên dữ liệu cũ', async () => {
    const db = await createTestDb({ withUuidOssp: true });
    try {
      const legacySql = await readFile(LEGACY_INIT_URL, 'utf8');
      await db.exec(legacySql);

      // Chèn dữ liệu theo đúng lược đồ cũ trước khi chạy migrate
      const userRes = await db.query<{ id: number }>(
        `INSERT INTO users (username, password_hash, role) VALUES ($1, $2, 'admin') RETURNING id`,
        ['legacy-admin', 'hash-demo']
      );
      const userId = userRes.rows[0].id;

      const sessRes = await db.query<{ id: number }>(
        `INSERT INTO stocktake_sessions (month, warehouse, status, created_by)
         VALUES ('2026-01', 'BONAP', 'draft', $1) RETURNING id`,
        [userId]
      );
      const sessionId = sessRes.rows[0].id;

      await db.query(
        `INSERT INTO stocktake_lines (session_id, product_id, product_name, system_qty, counted_qty, counted_by)
         VALUES ($1, 100, 'DEMO-ITEM', 10, 8, $2)`,
        [sessionId, userId]
      );

      await runMigrations(db);
      await runMigrations(db);

      const user = await db.query<{ username: string; token_version: number }>(
        `SELECT username, token_version FROM users WHERE id = $1`,
        [userId]
      );
      expect(user.rows[0]).toEqual({ username: 'legacy-admin', token_version: 0 });

      const line = await db.query<{
        product_name: string;
        company: string | null;
        category: string | null;
        unit: string | null;
        variance: string;
      }>(
        `SELECT product_name, company, category, unit, variance FROM stocktake_lines WHERE session_id = $1`,
        [sessionId]
      );
      expect(line.rows[0]).toEqual({
        product_name: 'DEMO-ITEM',
        company: null,
        category: null,
        unit: null,
        variance: '-2.000',
      });
    } finally {
      await db.close();
    }
  });
});
