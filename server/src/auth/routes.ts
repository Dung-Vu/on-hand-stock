import { Router, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { ApiError } from '../../../shared/catalog.ts';
import { isDbUnavailableError } from '../db/pool.ts';
import {
  DB_UNAVAILABLE_BODY,
  type AuthMiddleware,
  type AuthenticatedRequest,
} from './middleware.ts';
import { AuthError, type AuthService } from './service.ts';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_IP_USER = 10;
const MAX_FAILURES_PER_USER = 30;

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8),
  role: z.enum(['admin', 'counter']),
});

const updateUserSchema = z.object({
  password: z.string().min(8).optional(),
  role: z.enum(['admin', 'counter']).optional(),
  active: z.boolean().optional(),
});

interface FailureBucket {
  count: number;
  resetAt: number;
}

class FailureWindowTracker {
  private readonly buckets = new Map<string, FailureBucket>();
  private readonly maxFailures: number;
  private readonly now: () => number;

  constructor(maxFailures: number, now: () => number = () => Date.now()) {
    this.maxFailures = maxFailures;
    this.now = now;
  }

  isBlocked(key: string): boolean {
    const bucket = this.buckets.get(key);
    if (!bucket) return false;
    if (this.now() >= bucket.resetAt) {
      this.buckets.delete(key);
      return false;
    }
    return bucket.count >= this.maxFailures;
  }

  recordFailure(key: string): void {
    const current = this.now();
    const bucket = this.buckets.get(key);
    if (!bucket || current >= bucket.resetAt) {
      if (this.buckets.size >= 5000) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) this.buckets.delete(oldestKey);
      }
      this.buckets.set(key, { count: 1, resetAt: current + LOGIN_WINDOW_MS });
      return;
    }
    bucket.count++;
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

function sendApiError(res: Response, status: number, code: string, message: string): void {
  const body: ApiError = { error: { code, message } };
  res.status(status).json(body);
}

function handleAuthRouteError(res: Response, error: unknown): boolean {
  if (error instanceof AuthError) {
    sendApiError(res, error.status, error.code, error.message);
    return true;
  }
  if (isDbUnavailableError(error)) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`[Auth] Lỗi kết nối DB: ${detail}`);
    res.status(503).json(DB_UNAVAILABLE_BODY);
    return true;
  }
  return false;
}

const noopMiddleware: RequestHandler = (_req, _res, next) => next();

export function createAuthRouter(deps: {
  authService: AuthService;
  authMiddleware: AuthMiddleware;
  ensureMigrated: () => Promise<void>;
  publicRateLimiter?: RequestHandler;
  userRateLimiter?: RequestHandler;
  now?: () => number;
}): Router {
  const router = Router();
  const ipUserLimiter = new FailureWindowTracker(MAX_FAILURES_PER_IP_USER, deps.now);
  // Chặn brute-force khi kẻ tấn công đổi IP liên tục vào cùng một tên đăng nhập
  const userOnlyLimiter = new FailureWindowTracker(MAX_FAILURES_PER_USER, deps.now);
  const { authenticate, requireAdmin } = deps.authMiddleware;
  const publicGuard = deps.publicRateLimiter ?? noopMiddleware;
  const userGuard = deps.userRateLimiter ?? noopMiddleware;

  router.post('/login', publicGuard, async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    const { username, password } = parsed.data;
    const normalizedName = username.toLowerCase();
    const ipUserKey = `${req.ip ?? 'unknown'}|${normalizedName}`;
    if (ipUserLimiter.isBlocked(ipUserKey) || userOnlyLimiter.isBlocked(normalizedName)) {
      sendApiError(
        res,
        429,
        'RATE_LIMITED',
        'Bạn đã nhập sai quá nhiều lần, vui lòng thử lại sau 15 phút.'
      );
      return;
    }

    try {
      await deps.ensureMigrated();
      const response = await deps.authService.login(username, password, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      ipUserLimiter.reset(ipUserKey);
      userOnlyLimiter.reset(normalizedName);
      res.json(response);
    } catch (error) {
      if (error instanceof AuthError && error.status === 401) {
        ipUserLimiter.recordFailure(ipUserKey);
        userOnlyLimiter.recordFailure(normalizedName);
      }
      if (!handleAuthRouteError(res, error)) next(error);
    }
  });

  router.get('/me', authenticate, userGuard, (req, res) => {
    res.json((req as AuthenticatedRequest).authUser);
  });

  router.get('/users', authenticate, userGuard, requireAdmin, async (_req, res, next) => {
    try {
      await deps.ensureMigrated();
      res.json(await deps.authService.listUsers());
    } catch (error) {
      if (!handleAuthRouteError(res, error)) next(error);
    }
  });

  router.post('/users', authenticate, userGuard, requireAdmin, async (req, res, next) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(
        res,
        400,
        'INVALID_INPUT',
        'Tên đăng nhập (2-50 ký tự), mật khẩu (tối thiểu 8 ký tự) hoặc quyền không hợp lệ.'
      );
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      const user = await deps.authService.createUser(parsed.data, actor.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(201).json(user);
    } catch (error) {
      if (!handleAuthRouteError(res, error)) next(error);
    }
  });

  router.patch('/users/:id', authenticate, userGuard, requireAdmin, async (req, res, next) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã tài khoản không hợp lệ.');
      return;
    }

    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(
        res,
        400,
        'INVALID_INPUT',
        'Dữ liệu cập nhật không hợp lệ (mật khẩu mới cần tối thiểu 8 ký tự).'
      );
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      const user = await deps.authService.updateUser(targetId, parsed.data, actor.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json(user);
    } catch (error) {
      if (!handleAuthRouteError(res, error)) next(error);
    }
  });

  return router;
}
