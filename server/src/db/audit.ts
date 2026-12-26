import { isIP } from 'node:net';
import type { DbQueryable } from './pool.ts';

export interface AuditMeta {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
}

export interface AuditEntry extends AuditMeta {
  userId: number;
  action: 'LOGIN' | 'CREATE_USER' | 'UPDATE_USER' | 'LOCK' | 'UNLOCK' | 'DELETE_SHEET';
  entityType?: string;
  entityId?: number;
  details?: Record<string, unknown>;
}

function normalizeIp(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return isIP(trimmed) !== 0 ? trimmed : null;
}

export async function writeAuditLog(db: DbQueryable, entry: AuditEntry): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (user_id, action, entity_type, entity_id, details, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::inet, $7)`,
    [
      entry.userId,
      entry.action,
      entry.entityType ?? null,
      entry.entityId ?? null,
      entry.details ? JSON.stringify(entry.details) : null,
      normalizeIp(entry.ipAddress),
      entry.userAgent ?? null,
    ]
  );
}
