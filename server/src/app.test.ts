import http from 'node:http';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import type { CatalogResponse } from '../../shared/catalog.ts';
import { createApp, type AppDeps } from './app.ts';
import { createAuthMiddleware } from './auth/middleware.ts';
import { createAuthService } from './auth/service.ts';
import type { CatalogService } from './catalog/service.ts';
import { createMigrator } from './db/migrate.ts';
import type { DbPool } from './db/pool.ts';
import { OdooError } from './odoo/client.ts';
import { createStocktakeService } from './stocktake/service.ts';
import { ArteService } from './suppliers/arte/service.ts';
import { GimmerstaService } from './suppliers/gimmersta/service.ts';

const TEST_JWT_SECRET = 'app-test-secret';

function createUnavailableDb(): DbPool {
  const fail = () => {
    const err = new Error('connect ECONNREFUSED 127.0.0.1:5432') as Error & { code: string };
    err.code = 'ECONNREFUSED';
    return Promise.reject(err);
  };
  return {
    query: fail,
    exec: fail,
    transaction: fail,
    async close() {},
  };
}

async function withServer(
  overrides: Partial<AppDeps> & { db?: DbPool },
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const db = overrides.db ?? createUnavailableDb();
  const ensureMigrated = overrides.ensureMigrated ?? createMigrator(db);
  const catalogService: CatalogService = overrides.catalogService ?? {
    async getCatalog() {
      return { items: [], displayOnlyItems: [], fetchedAt: '2026-01-01T00:00:00.000Z', stale: false };
    },
  };
  const authService =
    overrides.authService ?? createAuthService({ db, jwtSecret: TEST_JWT_SECRET, saltRounds: 4 });
  const authMiddleware =
    overrides.authMiddleware ?? createAuthMiddleware(authService, ensureMigrated);
  const stocktakeService =
    overrides.stocktakeService ?? createStocktakeService({ db, catalogService });

  const app = createApp({
    catalogService,
    arteService: overrides.arteService ?? new ArteService(),
    gimmerstaService: overrides.gimmerstaService ?? new GimmerstaService(),
    authService,
    authMiddleware,
    stocktakeService,
    ensureMigrated,
    enableRequestLog: false,
    apiRateLimitMax: overrides.apiRateLimitMax,
  });

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close(err => (err ? reject(err) : resolve()))
    );
  }
}

describe('createApp', () => {
  it('trả GET /api/health đúng {"status":"ok"} và không bị giới hạn bởi rate limit chung', async () => {
    await withServer({ apiRateLimitMax: 2 }, async baseUrl => {
      const first = await fetch(`${baseUrl}/api/catalog`);
      const second = await fetch(`${baseUrl}/api/catalog`);
      const blocked = await fetch(`${baseUrl}/api/catalog`);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(blocked.status).toBe(429);
      const blockedBody = (await blocked.json()) as { error: { code: string; message: string } };
      expect(blockedBody.error.code).toBe('RATE_LIMITED');

      const health = await fetch(`${baseUrl}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: 'ok' });
    });
  });

  it('khi DB chết: /api/catalog vẫn chạy 200, còn auth và kiểm kho trả 503', async () => {
    await withServer({}, async baseUrl => {
      const catalogRes = await fetch(`${baseUrl}/api/catalog`);
      expect(catalogRes.status).toBe(200);

      const signedToken = jwt.sign(
        { userId: 1, username: 'admin', role: 'admin', tokenVersion: 0 },
        TEST_JWT_SECRET
      );
      const stocktakeRes = await fetch(`${baseUrl}/api/stocktake/sheets`, {
        headers: { Authorization: `Bearer ${signedToken}` },
      });
      expect(stocktakeRes.status).toBe(503);
      expect(await stocktakeRes.json()).toMatchObject({ error: { code: 'DB_UNAVAILABLE' } });
    });
  });

  it('truyền cờ refresh=1 tới catalogService và map lỗi Odoo sang ApiError tiếng Việt', async () => {
    const refreshFlags: boolean[] = [];
    let failWith: Error | null = null;

    const catalogService: CatalogService = {
      async getCatalog(options) {
        refreshFlags.push(Boolean(options?.forceRefresh));
        if (failWith) throw failWith;
        return {
          items: [
            {
              key: 'BONAP|GDT / JP|1',
              productId: 1,
              name: 'BON-TEST-01',
              company: 'bonario',
              warehouse: 'BONAP',
              category: 'GDT / JP',
              unit: 'Roll',
              onHand: 15,
              available: 15,
              incoming: null,
              lots: [],
              discontinued: false,
              status: 'in',
            },
          ],
          displayOnlyItems: [
            {
              key: 'BONAP|VB / DEMO|2',
              productId: 2,
              name: 'DISPLAY-DEMO',
              company: 'bonario',
              warehouse: 'BONAP',
              category: 'VB / DEMO',
              unit: 'Cái',
              onHand: 2,
              available: 2,
              incoming: null,
              lots: [],
              discontinued: false,
              status: 'in',
            },
          ],
          fetchedAt: '2026-05-01T00:00:00.000Z',
          stale: false,
        };
      },
    };

    await withServer({ catalogService }, async baseUrl => {
      const ok = await fetch(`${baseUrl}/api/catalog?refresh=1`);
      expect(ok.status).toBe(200);
      const okBody = (await ok.json()) as CatalogResponse;
      expect(okBody.items).toHaveLength(1);
      // Hàng trưng bày chỉ dùng trong server, không được lọt ra API
      expect(Object.keys(okBody).sort()).toEqual(['fetchedAt', 'items', 'stale']);
      expect(refreshFlags).toEqual([true]);

      failWith = new OdooError('secret odoo traceback 429', 'ODOO_RATE_LIMIT', {
        status: 429,
        retryable: true,
      });
      const rateLimited = await fetch(`${baseUrl}/api/catalog`);
      expect(rateLimited.status).toBe(429);
      expect(rateLimited.headers.get('retry-after')).toBe('120');
      const errBody = (await rateLimited.json()) as { error: { code: string; message: string } };
      expect(errBody.error.code).toBe('ODOO_RATE_LIMIT');
      expect(errBody.error.message).not.toContain('traceback');
    });
  });

  it('giữ nguyên validation lỗi cho ARTE/Gimmersta và báo 400 cho JSON sai cú pháp', async () => {
    await withServer({}, async baseUrl => {
      const badArte = await fetch(`${baseUrl}/api/arte/batches?reference=<bad>`);
      expect(badArte.status).toBe(400);
      expect(await badArte.json()).toMatchObject({ success: false, code: 'INVALID_REFERENCE' });

      const badArteCheck = await fetch(`${baseUrl}/api/arte/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: '60741', amount: -5 }),
      });
      expect(badArteCheck.status).toBe(400);
      expect(await badArteCheck.json()).toMatchObject({ success: false, code: 'INVALID_INPUT' });

      const badGimmersta = await fetch(`${baseUrl}/api/gimmersta/stock?product=https://evil.com/x`);
      expect(badGimmersta.status).toBe(400);
      expect(await badGimmersta.json()).toMatchObject({ success: false, code: 'INVALID_INPUT' });

      const badJson = await fetch(`${baseUrl}/api/arte/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid',
      });
      expect(badJson.status).toBe(400);
      expect(await badJson.json()).toMatchObject({ error: { code: 'INVALID_JSON' } });
    });
  });
});
