import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcrypt';
import { afterEach, describe, expect, it } from 'vitest';
import type { CatalogResponse } from '../../shared/catalog.ts';
import type { LoginResponse } from '../../shared/stocktake.ts';
import { createApp } from './app.ts';
import { createAuthMiddleware } from './auth/middleware.ts';
import { createAuthService } from './auth/service.ts';
import type { CatalogService } from './catalog/service.ts';
import { createMigrator, runMigrations } from './db/migrate.ts';
import { createTestDb } from './db/pglite-helper.ts';
import { createStocktakeService } from './stocktake/service.ts';
import { ArteService } from './suppliers/arte/service.ts';
import { GimmerstaService } from './suppliers/gimmersta/service.ts';

async function startRateLimitServer(options: { apiRateLimitMax?: number; userRateLimitMax?: number } = {}) {
  const db = await createTestDb();
  await runMigrations(db);
  const ensureMigrated = createMigrator(db);

  const hash = await bcrypt.hash('Password123', 4);
  await db.query(
    `INSERT INTO users (username, password_hash, role, is_active) VALUES ($1, $2, 'admin', true), ($3, $2, 'counter', true)`,
    ['user-a', hash, 'user-b']
  );

  const catalogService: CatalogService = {
    async getCatalog(): Promise<CatalogResponse> {
      return { items: [], fetchedAt: '2026-01-01T00:00:00.000Z', stale: false };
    },
  };
  const authService = createAuthService({ db, jwtSecret: 'rl-secret', saltRounds: 4 });
  const authMiddleware = createAuthMiddleware(authService, ensureMigrated);
  const stocktakeService = createStocktakeService({ db, catalogService });

  const app = createApp({
    catalogService,
    arteService: new ArteService(),
    gimmerstaService: new GimmerstaService(),
    authService,
    authMiddleware,
    stocktakeService,
    ensureMigrated,
    enableRequestLog: false,
    apiRateLimitMax: options.apiRateLimitMax,
    userRateLimitMax: options.userRateLimitMax,
  });

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function loginAs(username: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.1, 10.0.0.1',
      },
      body: JSON.stringify({ username, password: 'Password123' }),
    });
    return ((await res.json()) as LoginResponse).token;
  }

  return {
    baseUrl,
    loginAs,
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close(err => (err ? reject(err) : resolve()))
      );
      await db.close();
    },
  };
}

let active: { close: () => Promise<void> } | null = null;
afterEach(async () => {
  if (active) {
    await active.close();
    active = null;
  }
});

describe('proxy trust and rate limits', () => {
  it('tin 2 lớp proxy (cloudflared -> nginx) để không gộp IP thật của hai người dùng khác nhau', async () => {
    const ctx = await startRateLimitServer({ apiRateLimitMax: 2 });
    active = ctx;

    const clientA = { 'X-Forwarded-For': '203.0.113.10, 10.0.0.1' };
    const clientB = { 'X-Forwarded-For': '203.0.113.20, 10.0.0.1' };

    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: clientA })).status).toBe(200);
    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: clientA })).status).toBe(200);
    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: clientA })).status).toBe(429);

    // Client B đi qua cùng proxy 10.0.0.1 nhưng IP gốc khác phải vẫn được 200
    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: clientB })).status).toBe(200);
  });

  it('tách hạn mức route đã đăng nhập theo user id khỏi hạn mức công khai 300/IP', async () => {
    const ctx = await startRateLimitServer({ apiRateLimitMax: 2, userRateLimitMax: 2 });
    active = ctx;

    const tokenA = await ctx.loginAs('user-a');
    const tokenB = await ctx.loginAs('user-b');
    const sameIp = '203.0.113.55, 10.0.0.1';

    // Làm cạn hạn mức công khai của IP này
    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: { 'X-Forwarded-For': sameIp } })).status).toBe(200);
    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: { 'X-Forwarded-For': sameIp } })).status).toBe(200);
    expect((await fetch(`${ctx.baseUrl}/api/catalog`, { headers: { 'X-Forwarded-For': sameIp } })).status).toBe(429);

    // Route đã đăng nhập (tài khoản & kiểm kho) không bị chặn bởi hạn mức công khai và đếm riêng theo user id
    const authA = { Authorization: `Bearer ${tokenA}`, 'X-Forwarded-For': sameIp };
    const authB = { Authorization: `Bearer ${tokenB}`, 'X-Forwarded-For': sameIp };

    expect((await fetch(`${ctx.baseUrl}/api/auth/me`, { headers: authA })).status).toBe(200);
    expect((await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, { headers: authA })).status).toBe(200);
    expect((await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, { headers: authA })).status).toBe(429);

    // User B cùng IP vẫn còn nguyên hạn mức của mình
    expect((await fetch(`${ctx.baseUrl}/api/stocktake/sheets`, { headers: authB })).status).toBe(200);
  });

  it('chặn đăng nhập sau 30 lần sai/15 phút theo tên ngay cả khi xoay vòng nhiều IP', async () => {
    const ctx = await startRateLimitServer({ apiRateLimitMax: 100 });
    active = ctx;

    for (let i = 1; i <= 30; i++) {
      const res = await fetch(`${ctx.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `198.51.100.${i}, 10.0.0.1`,
        },
        body: JSON.stringify({ username: 'user-a', password: 'wrong-password' }),
      });
      expect(res.status).toBe(401);
    }

    const blocked = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.99, 10.0.0.1',
      },
      body: JSON.stringify({ username: 'user-a', password: 'Password123' }),
    });
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
  });
});
