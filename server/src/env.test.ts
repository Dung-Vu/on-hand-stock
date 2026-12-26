import { describe, expect, it } from 'vitest';
import { parseEnv, parseMonitorVariantIds } from './env.ts';

const baseEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/stock',
  JWT_SECRET: 'test-jwt-secret-value',
  ODOO_URL: 'https://demo.odoo.local/',
  ODOO_DB: 'demo-db',
  ODOO_USER_ID: '42',
  ODOO_API_KEY: 'test-key',
};

describe('parseEnv', () => {
  it('suy ra endpoint jsonrpc từ ODOO_URL và dùng giá trị mặc định hợp lệ', () => {
    const env = parseEnv(baseEnv);
    expect(env.port).toBe(4001);
    expect(env.nodeEnv).toBe('development');
    expect(env.databaseUrl).toBe('postgresql://user:pass@localhost:5432/stock');
    expect(env.jwtSecret).toBe('test-jwt-secret-value');
    expect(env.odoo).toEqual({
      endpoint: 'https://demo.odoo.local/jsonrpc',
      database: 'demo-db',
      userId: 42,
      apiKey: 'test-key',
    });
    expect(env.monitorVariantIds).toEqual([]);
  });

  it('ưu tiên ODOO_API_ENDPOINT và ODOO_DATABASE khi cùng khai báo', () => {
    const env = parseEnv({
      ...baseEnv,
      PORT: '4201',
      NODE_ENV: 'production',
      ODOO_API_ENDPOINT: 'https://custom.odoo.local/jsonrpc',
      ODOO_DATABASE: 'primary-db',
      MONITOR_VARIANT_IDS: '101, 202;101, abc',
      ARTE_EMAIL: 'partner@example.com',
      ARTE_PASSWORD: 'pw',
      GIMMERSTA_EMAIL: 'g@example.com',
      GIMMERSTA_PASSWORD: 'gp',
    });

    expect(env.port).toBe(4201);
    expect(env.nodeEnv).toBe('production');
    expect(env.odoo.endpoint).toBe('https://custom.odoo.local/jsonrpc');
    expect(env.odoo.database).toBe('primary-db');
    expect(env.monitorVariantIds).toEqual([101, 202]);
    expect(env.arte).toEqual({ email: 'partner@example.com', password: 'pw' });
    expect(env.gimmersta).toEqual({ email: 'g@example.com', password: 'gp' });
  });

  it('báo lỗi khi thiếu cấu hình Odoo, DATABASE_URL hoặc JWT_SECRET', () => {
    expect(() => parseEnv({ ...baseEnv, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...baseEnv, JWT_SECRET: '   ' })).toThrow(/JWT_SECRET/);
    expect(() => parseEnv({ ...baseEnv, ODOO_URL: undefined })).toThrow(/ODOO_API_ENDPOINT/);
    expect(() => parseEnv({ ...baseEnv, ODOO_DB: undefined })).toThrow(/ODOO_DATABASE/);
    expect(() => parseEnv({ ...baseEnv, ODOO_USER_ID: 'abc' })).toThrow(/ODOO_USER_ID/);
    expect(() => parseEnv({ ...baseEnv, ODOO_API_KEY: '   ' })).toThrow(/ODOO_API_KEY/);
  });

  it('tách và khử trùng lặp MONITOR_VARIANT_IDS', () => {
    expect(parseMonitorVariantIds('1,2;3, 2')).toEqual([1, 2, 3]);
    expect(parseMonitorVariantIds('')).toEqual([]);
  });
});
