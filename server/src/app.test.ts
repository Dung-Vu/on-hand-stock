import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import type { CatalogResponse } from '../../shared/catalog.ts';
import { createApp, type AppDeps } from './app.ts';
import type { CatalogService } from './catalog/service.ts';
import { OdooError } from './odoo/client.ts';
import { ArteService } from './suppliers/arte/service.ts';
import { GimmerstaService } from './suppliers/gimmersta/service.ts';

async function withServer(
  deps: Partial<AppDeps>,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const defaultCatalog: CatalogService = {
    async getCatalog(): Promise<CatalogResponse> {
      return { items: [], fetchedAt: '2026-01-01T00:00:00.000Z', stale: false };
    },
  };
  const app = await createApp({
    catalogService: deps.catalogService ?? defaultCatalog,
    arteService: deps.arteService ?? new ArteService(),
    gimmerstaService: deps.gimmerstaService ?? new GimmerstaService(),
    enableRequestLog: false,
    ...deps,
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
          fetchedAt: '2026-05-01T00:00:00.000Z',
          stale: false,
        };
      },
    };

    await withServer({ catalogService }, async baseUrl => {
      const ok = await fetch(`${baseUrl}/api/catalog?refresh=1`);
      expect(ok.status).toBe(200);
      const payload = (await ok.json()) as CatalogResponse;
      expect(payload.items).toHaveLength(1);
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

  it('giữ nguyên validation lỗi cho ARTE/Gimmersta và không nạp legacy stocktake khi thiếu DATABASE_URL', async () => {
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

      const authRes = await fetch(`${baseUrl}/api/auth/login`, { method: 'POST' });
      expect(authRes.status).toBe(404);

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
