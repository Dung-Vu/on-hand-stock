import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { LoginResponse, User } from '../../../shared/stocktake.ts';
import { writeAuditLog, type AuditMeta } from '../db/audit.ts';
import {
  AuthError,
  mapUser,
  type AuthService,
  type AuthServiceDeps,
  type CreateUserInput,
  type PublicUserRow,
  type UpdateUserInput,
  type UserRow,
} from './types.ts';

export {
  AuthError,
  type AuthService,
  type AuthServiceDeps,
  type CreateUserInput,
  type UpdateUserInput,
} from './types.ts';

interface TokenPayload {
  userId?: unknown;
  tokenVersion?: unknown;
}

const TOKEN_EXPIRES_IN = '24h';
const INVALID_CREDENTIALS_MSG = 'Tên đăng nhập hoặc mật khẩu không đúng.';

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const saltRounds = deps.saltRounds ?? 10;
  // Hash giả cùng cost để luôn chạy bcrypt.compare khi sai tên, tránh lộ tài khoản qua thời gian phản hồi
  const dummyHash = bcrypt.hashSync('timing-equalizer-placeholder', saltRounds);

  return {
    async login(username: string, password: string, meta?: AuditMeta): Promise<LoginResponse> {
      const normalized = username.trim();
      const result = await deps.db.query<UserRow>(
        `SELECT id, username, password_hash, role, is_active, token_version, last_login_at
         FROM users
         WHERE username = $1`,
        [normalized]
      );
      const row = result.rows[0];
      const passwordValid = await bcrypt.compare(password, row ? row.password_hash : dummyHash);

      if (!row || !row.is_active || !passwordValid) {
        throw new AuthError(INVALID_CREDENTIALS_MSG, 'UNAUTHENTICATED', 401);
      }

      const updated = await deps.db.query<PublicUserRow>(
        `UPDATE users
         SET last_login_at = NOW()
         WHERE id = $1
         RETURNING id, username, role, is_active, last_login_at`,
        [row.id]
      );

      await writeAuditLog(deps.db, {
        userId: Number(row.id),
        action: 'LOGIN',
        entityType: 'user',
        entityId: Number(row.id),
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });

      const user = mapUser(updated.rows[0] ?? row);
      const token = jwt.sign(
        {
          userId: user.id,
          username: user.username,
          role: user.role,
          tokenVersion: Number(row.token_version),
        },
        deps.jwtSecret,
        { expiresIn: TOKEN_EXPIRES_IN }
      );

      return { token, user };
    },

    async verifyAccessToken(token: string): Promise<User> {
      let decoded: TokenPayload;
      try {
        const raw = jwt.verify(token, deps.jwtSecret);
        if (!raw || typeof raw !== 'object') {
          throw new AuthError('Phiên đăng nhập không hợp lệ.', 'UNAUTHENTICATED', 401);
        }
        decoded = raw as TokenPayload;
      } catch (err) {
        if (err instanceof AuthError) throw err;
        throw new AuthError('Phiên đăng nhập không hợp lệ hoặc đã hết hạn.', 'UNAUTHENTICATED', 401);
      }

      const userId = Number(decoded.userId);
      const tokenVersion = decoded.tokenVersion;
      if (!Number.isInteger(userId) || typeof tokenVersion !== 'number') {
        throw new AuthError('Phiên đăng nhập không hợp lệ.', 'UNAUTHENTICATED', 401);
      }

      const result = await deps.db.query<UserRow>(
        `SELECT id, username, password_hash, role, is_active, token_version, last_login_at
         FROM users
         WHERE id = $1`,
        [userId]
      );
      const row = result.rows[0];

      if (!row || !row.is_active || Number(row.token_version) !== tokenVersion) {
        throw new AuthError('Phiên đăng nhập đã hết hiệu lực.', 'UNAUTHENTICATED', 401);
      }

      return mapUser(row);
    },

    async listUsers(): Promise<User[]> {
      const result = await deps.db.query<PublicUserRow>(
        `SELECT id, username, role, is_active, last_login_at
         FROM users
         ORDER BY created_at DESC, id DESC`
      );
      return result.rows.map(mapUser);
    },

    async createUser(input: CreateUserInput, actorId: number, meta?: AuditMeta): Promise<User> {
      const username = input.username.trim();
      const passwordHash = await bcrypt.hash(input.password, saltRounds);

      try {
        return await deps.db.transaction(async tx => {
          const inserted = await tx.query<PublicUserRow>(
            `INSERT INTO users (username, password_hash, role, created_by)
             VALUES ($1, $2, $3, $4)
             RETURNING id, username, role, is_active, last_login_at`,
            [username, passwordHash, input.role, actorId]
          );
          const created = mapUser(inserted.rows[0]);
          await writeAuditLog(tx, {
            userId: actorId,
            action: 'CREATE_USER',
            entityType: 'user',
            entityId: created.id,
            details: { username: created.username, role: created.role },
            ipAddress: meta?.ipAddress,
            userAgent: meta?.userAgent,
          });
          return created;
        });
      } catch (err) {
        if ((err as { code?: string } | null)?.code === '23505') {
          throw new AuthError('Tên đăng nhập đã tồn tại.', 'USER_EXISTS', 409);
        }
        throw err;
      }
    },

    async updateUser(
      targetId: number,
      input: UpdateUserInput,
      actorId: number,
      meta?: AuditMeta
    ): Promise<User> {
      if (targetId === actorId && input.role !== undefined && input.role !== 'admin') {
        throw new AuthError('Không thể tự hạ quyền của chính mình.', 'CANNOT_DEMOTE_SELF', 400);
      }
      if (targetId === actorId && input.active === false) {
        throw new AuthError(
          'Không thể tự khoá tài khoản của chính mình.',
          'CANNOT_DEACTIVATE_SELF',
          400
        );
      }

      const assignments: string[] = [];
      const params: unknown[] = [];

      if (input.password !== undefined) {
        params.push(await bcrypt.hash(input.password, saltRounds));
        assignments.push(`password_hash = $${params.length}`);
      }
      if (input.role !== undefined) {
        params.push(input.role);
        assignments.push(`role = $${params.length}`);
      }
      if (input.active !== undefined) {
        params.push(input.active);
        assignments.push(`is_active = $${params.length}`);
      }

      // Đổi mật khẩu hoặc khoá tài khoản phải vô hiệu hoá toàn bộ token đã cấp trước đó
      if (input.password !== undefined || input.active === false) {
        assignments.push('token_version = token_version + 1');
      }

      if (assignments.length === 0) {
        const current = await deps.db.query<PublicUserRow>(
          `SELECT id, username, role, is_active, last_login_at FROM users WHERE id = $1`,
          [targetId]
        );
        if (!current.rows[0]) {
          throw new AuthError('Không tìm thấy tài khoản.', 'USER_NOT_FOUND', 404);
        }
        return mapUser(current.rows[0]);
      }

      return deps.db.transaction(async tx => {
        params.push(targetId);
        const updated = await tx.query<PublicUserRow>(
          `UPDATE users
           SET ${assignments.join(', ')}, updated_at = NOW()
           WHERE id = $${params.length}
           RETURNING id, username, role, is_active, last_login_at`,
          params
        );
        const row = updated.rows[0];
        if (!row) {
          throw new AuthError('Không tìm thấy tài khoản.', 'USER_NOT_FOUND', 404);
        }

        const user = mapUser(row);
        await writeAuditLog(tx, {
          userId: actorId,
          action: 'UPDATE_USER',
          entityType: 'user',
          entityId: user.id,
          details: {
            role: input.role,
            active: input.active,
            passwordChanged: input.password !== undefined,
          },
          ipAddress: meta?.ipAddress,
          userAgent: meta?.userAgent,
        });
        return user;
      });
    },
  };
}
