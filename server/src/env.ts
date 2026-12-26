import { z } from 'zod';

export interface OdooEnvConfig {
  endpoint: string;
  database: string;
  userId: number;
  apiKey: string;
}

export interface SupplierCredentials {
  email: string | undefined;
  password: string | undefined;
}

export interface AppEnv {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  odoo: OdooEnvConfig;
  monitorVariantIds: number[];
  arte: SupplierCredentials;
  gimmersta: SupplierCredentials;
}

const optionalTrimmed = z
  .string()
  .optional()
  .transform(value => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  });

const requiredTrimmed = (name: string) =>
  z
    .string({ error: `Thiếu ${name}` })
    .transform(value => value.trim())
    .refine(value => value.length > 0, `Thiếu ${name}`);

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  DATABASE_URL: requiredTrimmed('DATABASE_URL'),
  JWT_SECRET: requiredTrimmed('JWT_SECRET'),
  ODOO_URL: optionalTrimmed,
  ODOO_API_ENDPOINT: optionalTrimmed,
  ODOO_DATABASE: optionalTrimmed,
  ODOO_DB: optionalTrimmed,
  ODOO_USER_ID: z.coerce.number().int().positive(),
  ODOO_API_KEY: requiredTrimmed('ODOO_API_KEY'),
  MONITOR_VARIANT_IDS: optionalTrimmed,
  ARTE_EMAIL: optionalTrimmed,
  ARTE_PASSWORD: z
    .string()
    .optional()
    .transform(value => (value && value.length > 0 ? value : undefined)),
  GIMMERSTA_EMAIL: optionalTrimmed,
  GIMMERSTA_PASSWORD: z
    .string()
    .optional()
    .transform(value => (value && value.length > 0 ? value : undefined)),
});

function resolveOdooEndpoint(explicitEndpoint?: string, baseUrl?: string): string | null {
  if (explicitEndpoint) return explicitEndpoint;
  if (!baseUrl) return null;
  const cleaned = baseUrl.replace(/\/+$/, '');
  return cleaned.endsWith('/jsonrpc') ? cleaned : `${cleaned}/jsonrpc`;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseMonitorVariantIds(raw?: string): number[] {
  if (!raw) return [];
  const ids = new Set<number>();
  for (const part of raw.replace(/;/g, ',').split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const num = Number.parseInt(trimmed, 10);
    if (Number.isFinite(num)) ids.add(num);
  }
  return Array.from(ids);
}

/**
 * Đọc và kiểm tra toàn bộ biến môi trường tại một chỗ duy nhất để các module khác không đọc process.env.
 */
export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = rawEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map(issue => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Cấu hình môi trường không hợp lệ: ${details}`);
  }

  const data = parsed.data;
  const endpoint = resolveOdooEndpoint(data.ODOO_API_ENDPOINT, data.ODOO_URL);
  if (!endpoint || !isHttpUrl(endpoint)) {
    throw new Error('Cấu hình môi trường không hợp lệ: thiếu hoặc sai ODOO_API_ENDPOINT / ODOO_URL');
  }

  // Hỗ trợ cả hai tên biến prod cũ để không phải sửa .env.production
  const database = data.ODOO_DATABASE ?? data.ODOO_DB;
  if (!database) {
    throw new Error('Cấu hình môi trường không hợp lệ: thiếu ODOO_DATABASE hoặc ODOO_DB');
  }

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    databaseUrl: data.DATABASE_URL,
    jwtSecret: data.JWT_SECRET,
    odoo: {
      endpoint,
      database,
      userId: data.ODOO_USER_ID,
      apiKey: data.ODOO_API_KEY,
    },
    monitorVariantIds: parseMonitorVariantIds(data.MONITOR_VARIANT_IDS),
    arte: {
      email: data.ARTE_EMAIL,
      password: data.ARTE_PASSWORD,
    },
    gimmersta: {
      email: data.GIMMERSTA_EMAIL,
      password: data.GIMMERSTA_PASSWORD,
    },
  };
}
