import { readFile } from 'node:fs/promises';
import type { DbPool } from './pool.ts';

const SCHEMA_URL = new URL('./schema.sql', import.meta.url);

export async function runMigrations(db: DbPool): Promise<void> {
  const sql = await readFile(SCHEMA_URL, 'utf8');
  await db.exec(sql);
}

/**
 * Gộp các lượt gọi migrate và cho phép thử lại khi DB mới khởi động sau server.
 */
export function createMigrator(db: DbPool): () => Promise<void> {
  let done = false;
  let inflight: Promise<void> | null = null;

  return async () => {
    if (done) return;
    if (inflight) return inflight;

    inflight = runMigrations(db)
      .then(() => {
        done = true;
      })
      .finally(() => {
        inflight = null;
      });

    return inflight;
  };
}
