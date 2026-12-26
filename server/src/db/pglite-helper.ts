import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import type { DbPool, DbQueryable, QueryResult, QueryResultRow } from './pool.ts';

export async function createTestDb(options: { withUuidOssp?: boolean } = {}): Promise<DbPool> {
  const pg = new PGlite(
    options.withUuidOssp ? { extensions: { uuid_ossp } } : undefined
  );
  await pg.waitReady;

  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: readonly unknown[]
    ): Promise<QueryResult<T>> {
      const res = await pg.query<T>(text, params ? [...params] : undefined);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },

    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },

    async transaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
      return pg.transaction(async tx =>
        fn({
          async query<R extends QueryResultRow = QueryResultRow>(
            text: string,
            params?: readonly unknown[]
          ): Promise<QueryResult<R>> {
            const res = await tx.query<R>(text, params ? [...params] : undefined);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        })
      );
    },

    async close(): Promise<void> {
      await pg.close();
    },
  };
}
