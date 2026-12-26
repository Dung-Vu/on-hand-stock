import type { LoginResponse, Role, User } from '../../../shared/stocktake.ts';
import type { AuditMeta } from '../db/audit.ts';
import type { DbPool } from '../db/pool.ts';

export class AuthError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.status = status;
  }
}

export interface PublicUserRow {
  [column: string]: unknown;
  id: number;
  username: string;
  role: Role;
  is_active: boolean;
  last_login_at: Date | string | null;
}

export interface UserRow extends PublicUserRow {
  password_hash: string;
  token_version: number;
}

export interface AuthServiceDeps {
  db: DbPool;
  jwtSecret: string;
  saltRounds?: number;
}

export interface CreateUserInput {
  username: string;
  password: string;
  role: Role;
}

export interface UpdateUserInput {
  password?: string;
  role?: Role;
  active?: boolean;
}

export interface AuthService {
  login(username: string, password: string, meta?: AuditMeta): Promise<LoginResponse>;
  verifyAccessToken(token: string): Promise<User>;
  listUsers(): Promise<User[]>;
  createUser(input: CreateUserInput, actorId: number, meta?: AuditMeta): Promise<User>;
  updateUser(
    targetId: number,
    input: UpdateUserInput,
    actorId: number,
    meta?: AuditMeta
  ): Promise<User>;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function mapUser(row: PublicUserRow): User {
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    active: Boolean(row.is_active),
    lastLoginAt: toIso(row.last_login_at),
  };
}
