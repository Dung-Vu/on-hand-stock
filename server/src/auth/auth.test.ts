import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcrypt';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import type { LoginResponse, User } from '../../../shared/stocktake.ts';
import { createMigrator, runMigrations } from '../db/migrate.ts';
import { createTestDb } from '../db/pglite-helper.ts';
import type { DbPool } from '../db/pool.ts';
import { createAuthMiddleware } from './middleware.ts';
import { createAuthRouter } from './routes.ts';
import { createAuthService } from './service.ts';

const JWT_SECRET = 'unit-test-secret-key';

async function setupAuthServer() {
  const db = await createTestDb();
  await runMigrations(db);
  const ensureMigrated = createMigrator(db);
  const authService = createAuthService({ db, jwtSecret: JWT_SECRET, saltRounds: 4 });
  const authMiddleware = createAuthMiddleware(authService, ensureMigrated);

  const hash = await bcrypt.hash('AdminPass123', 4);
  await db.query(
    `INSERT INTO users (username, password_hash, role, is_active) VALUES ($1, $2, 'admin', true)`,
    ['admin-demo', hash]
  );

  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter({ authService, authMiddleware, ensureMigrated }));

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    db,
    baseUrl,
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close(err => (err ? reject(err) : resolve()))
      );
      await db.close();
    },
  };
}

let activeDb: { close: () => Promise<void> } | null = null;
afterEach(async () => {
  if (activeDb) {
    await activeDb.close();
    activeDb = null;
  }
});

async function login(baseUrl: string, username: string, password: string) {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

describe('auth module', () => {
  it('đăng nhập, bỏ qua ?token=, chỉ chấp nhận Bearer và ghi audit LOGIN', async () => {
    const ctx = await setupAuthServer();
    activeDb = ctx;

    const wrongUser = await login(ctx.baseUrl, 'nobody', 'WrongPass123');
    const wrongPass = await login(ctx.baseUrl, 'admin-demo', 'WrongPass123');
    expect(wrongUser.status).toBe(401);
    expect(wrongPass.status).toBe(401);
    expect(await wrongUser.json()).toEqual(await wrongPass.json());

    const okRes = await login(ctx.baseUrl, 'admin-demo', 'AdminPass123');
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as LoginResponse;
    expect(body.user.username).toBe('admin-demo');
    expect(body.user.role).toBe('admin');

    // Không chấp nhận truyền token qua query ?token=
    const viaQuery = await fetch(`${ctx.baseUrl}/api/auth/me?token=${body.token}`);
    expect(viaQuery.status).toBe(401);

    const viaHeader = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${body.token}` },
    });
    expect(viaHeader.status).toBe(200);
    expect((await viaHeader.json()) as User).toMatchObject({ username: 'admin-demo', active: true });

    const audits = await ctx.db.query<{ action: string }>(
      `SELECT action FROM audit_log ORDER BY id ASC`
    );
    expect(audits.rows.map(r => r.action)).toEqual(['LOGIN']);
  });

  it('vô hiệu hoá token cũ khi đổi mật khẩu hoặc khoá tài khoản, và chặn admin tự khoá/hạ quyền', async () => {
    const ctx = await setupAuthServer();
    activeDb = ctx;

    const adminLogin = (await (await login(ctx.baseUrl, 'admin-demo', 'AdminPass123')).json()) as LoginResponse;
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminLogin.token}`,
    };

    // Mật khẩu < 8 ký tự bị chặn
    const shortPw = await fetch(`${ctx.baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ username: 'staff01', password: 'short', role: 'counter' }),
    });
    expect(shortPw.status).toBe(400);

    // Tạo tài khoản counter hợp lệ
    const createRes = await fetch(`${ctx.baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ username: 'staff01', password: 'Password123', role: 'counter' }),
    });
    expect(createRes.status).toBe(201);
    const staff = (await createRes.json()) as User;

    // Counter đăng nhập lấy token cũ
    const staffLogin = (await (await login(ctx.baseUrl, 'staff01', 'Password123')).json()) as LoginResponse;
    const oldStaffToken = staffLogin.token;

    // Counter không được gọi API quản lý user
    const forbidden = await fetch(`${ctx.baseUrl}/api/auth/users`, {
      headers: { Authorization: `Bearer ${oldStaffToken}` },
    });
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });

    // Đổi mật khẩu của staff -> token cũ lập tức hết hiệu lực
    const patchPw = await fetch(`${ctx.baseUrl}/api/auth/users/${staff.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ password: 'NewPassword456' }),
    });
    expect(patchPw.status).toBe(200);

    const afterPwChange = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${oldStaffToken}` },
    });
    expect(afterPwChange.status).toBe(401);

    // Đăng nhập lại bằng mật khẩu mới rồi khoá tài khoản -> token mới cũng hết hiệu lực
    const staffRelogin = (await (await login(ctx.baseUrl, 'staff01', 'NewPassword456')).json()) as LoginResponse;
    await fetch(`${ctx.baseUrl}/api/auth/users/${staff.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ active: false }),
    });
    const afterLock = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${staffRelogin.token}` },
    });
    expect(afterLock.status).toBe(401);

    // Admin không thể tự hạ quyền hoặc tự khoá chính mình
    const selfDemote = await fetch(`${ctx.baseUrl}/api/auth/users/${adminLogin.user.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ role: 'counter' }),
    });
    expect(selfDemote.status).toBe(400);

    const selfDeactivate = await fetch(`${ctx.baseUrl}/api/auth/users/${adminLogin.user.id}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ active: false }),
    });
    expect(selfDeactivate.status).toBe(400);

    const auditActions = await ctx.db.query<{ action: string }>(
      `SELECT action FROM audit_log ORDER BY id ASC`
    );
    expect(auditActions.rows.map(r => r.action)).toEqual([
      'LOGIN',
      'CREATE_USER',
      'LOGIN',
      'UPDATE_USER',
      'LOGIN',
      'UPDATE_USER',
    ]);
  });

  it('giới hạn 10 lần sai trong 15 phút theo IP + tên đăng nhập', async () => {
    const ctx = await setupAuthServer();
    activeDb = ctx;

    for (let i = 0; i < 10; i++) {
      const res = await login(ctx.baseUrl, 'admin-demo', 'wrong-pass');
      expect(res.status).toBe(401);
    }

    const blocked = await login(ctx.baseUrl, 'admin-demo', 'AdminPass123');
    expect(blocked.status).toBe(429);

    // Tên đăng nhập khác từ cùng IP vẫn không bị chặn
    const otherUser = await login(ctx.baseUrl, 'other-user', 'wrong-pass');
    expect(otherUser.status).toBe(401);
  });

  it('trả 503 khi DB không khả dụng', async () => {
    const brokenDb: DbPool = {
      async query() {
        const err = new Error('connect ECONNREFUSED') as Error & { code: string };
        err.code = 'ECONNREFUSED';
        throw err;
      },
      async exec() {
        const err = new Error('connect ECONNREFUSED') as Error & { code: string };
        err.code = 'ECONNREFUSED';
        throw err;
      },
      async transaction() {
        const err = new Error('connect ECONNREFUSED') as Error & { code: string };
        err.code = 'ECONNREFUSED';
        throw err;
      },
      async close() {},
    };
    const ensureMigrated = createMigrator(brokenDb);
    const authService = createAuthService({ db: brokenDb, jwtSecret: JWT_SECRET, saltRounds: 4 });
    const authMiddleware = createAuthMiddleware(authService, ensureMigrated);
    const app = express();
    app.use(express.json());
    app.use('/api/auth', createAuthRouter({ authService, authMiddleware, ensureMigrated }));

    const server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    activeDb = {
      close: () =>
        new Promise<void>((resolve, reject) =>
          server.close(err => (err ? reject(err) : resolve()))
        ),
    };

    const res = await login(baseUrl, 'admin-demo', 'AdminPass123');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'DB_UNAVAILABLE' } });
  });
});
