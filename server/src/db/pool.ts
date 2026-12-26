import { Pool, type PoolClient } from 'pg';

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface QueryResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number | null;
}

export interface DbQueryable {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[]
  ): Promise<QueryResult<T>>;
}

export interface DbPool extends DbQueryable {
  transaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EPIPE',
  '08000',
  '08003',
  '08006',
  '57P01',
  '57P02',
  '57P03',
]);

export function isDbUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; message?: unknown; errors?: unknown[] };
  if (typeof candidate.code === 'string' && DB_UNAVAILABLE_CODES.has(candidate.code)) {
    return true;
  }
  // AggregateError từ pg/net khi thử cả IPv4 và IPv6 đều ECONNREFUSED
  if (Array.isArray(candidate.errors) && candidate.errors.some(isDbUnavailableError)) {
    return true;
  }
  if (typeof candidate.message === 'string') {
    return /connection terminated|timeout exceeded when trying to connect|cannot connect|ECONNREFUSED/i.test(
      candidate.message
    );
  }
  return false;
}

function wrapClient(client: PoolClient): DbQueryable {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: readonly unknown[]
    ): Promise<QueryResult<T>> {
      const result = await client.query<T>(text, params ? [...params] : undefined);
      return { rows: result.rows, rowCount: result.rowCount };
    },
  };
}

export function createPgPool(databaseUrl: string): DbPool {
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: false,
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 3_000,
  });

  // Không dừng tiến trình khi DB rớt kết nối để /api/catalog vẫn tiếp tục phục vụ
  pool.on('error', err => {
    console.error(`[DB] Lỗi kết nối nền PostgreSQL: ${err.message}`);
  });

  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: readonly unknown[]
    ): Promise<QueryResult<T>> {
      const result = await pool.query<T>(text, params ? [...params] : undefined);
      return { rows: result.rows, rowCount: result.rowCount };
    },

    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },

    async transaction<T>(fn: (tx: DbQueryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const value = await fn(wrapClient(client));
        await client.query('COMMIT');
        return value;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Bỏ qua lỗi rollback nếu kết nối đã ngắt
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async close(): Promise<void> {
      await pool.end();
    },
  };
}
