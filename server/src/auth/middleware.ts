import type { Request, RequestHandler } from 'express';
import type { ApiError } from '../../../shared/catalog.ts';
import type { User } from '../../../shared/stocktake.ts';
import { isDbUnavailableError } from '../db/pool.ts';
import { AuthError, type AuthService } from './service.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: User;
}

export interface AuthMiddleware {
  authenticate: RequestHandler;
  requireAdmin: RequestHandler;
}

export const DB_UNAVAILABLE_BODY: ApiError = {
  error: {
    code: 'DB_UNAVAILABLE',
    message: 'Cơ sở dữ liệu kiểm kho tạm thời không khả dụng, vui lòng thử lại sau.',
  },
};

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function createAuthMiddleware(
  authService: AuthService,
  ensureMigrated: () => Promise<void>
): AuthMiddleware {
  const authenticate: RequestHandler = async (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
      const body: ApiError = {
        error: { code: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập để tiếp tục.' },
      };
      res.status(401).json(body);
      return;
    }

    try {
      await ensureMigrated();
      const user = await authService.verifyAccessToken(token);
      (req as AuthenticatedRequest).authUser = user;
      next();
    } catch (error) {
      if (error instanceof AuthError) {
        const body: ApiError = { error: { code: error.code, message: error.message } };
        res.status(error.status).json(body);
        return;
      }
      if (isDbUnavailableError(error)) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error(`[Auth] DB không khả dụng khi xác thực: ${detail}`);
        res.status(503).json(DB_UNAVAILABLE_BODY);
        return;
      }
      next(error);
    }
  };

  const requireAdmin: RequestHandler = (req, res, next) => {
    const user = (req as AuthenticatedRequest).authUser;
    if (!user) {
      const body: ApiError = {
        error: { code: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập để tiếp tục.' },
      };
      res.status(401).json(body);
      return;
    }
    if (user.role !== 'admin') {
      const body: ApiError = {
        error: { code: 'FORBIDDEN', message: 'Chức năng này chỉ dành cho quản trị viên.' },
      };
      res.status(403).json(body);
      return;
    }
    next();
  };

  return { authenticate, requireAdmin };
}
