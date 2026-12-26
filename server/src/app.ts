import express, { type ErrorRequestHandler, type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { ApiError } from '../../shared/catalog.ts';
import type { AuthMiddleware, AuthenticatedRequest } from './auth/middleware.ts';
import { createAuthRouter } from './auth/routes.ts';
import type { AuthService } from './auth/service.ts';
import { createCatalogRouter } from './catalog/routes.ts';
import type { CatalogService } from './catalog/service.ts';
import { createStocktakeRouter } from './stocktake/routes.ts';
import type { StocktakeService } from './stocktake/service.ts';
import { createArteRouter } from './suppliers/arte/routes.ts';
import type { ArteService } from './suppliers/arte/service.ts';
import { createGimmerstaRouter } from './suppliers/gimmersta/routes.ts';
import type { GimmerstaService } from './suppliers/gimmersta/service.ts';

export interface AppDeps {
  catalogService: CatalogService;
  arteService: ArteService;
  gimmerstaService: GimmerstaService;
  authService: AuthService;
  authMiddleware: AuthMiddleware;
  stocktakeService: StocktakeService;
  ensureMigrated: () => Promise<void>;
  enableRequestLog?: boolean;
  apiRateLimitMax?: number;
  userRateLimitMax?: number;
}

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export function createApp(deps: AppDeps): Express {
  const app = express();

  // Prod đi qua 2 lớp proxy (cloudflared -> nginx -> backend) nên phải tin 2 hop để đọc đúng IP gốc
  app.set('trust proxy', 2);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  if (deps.enableRequestLog !== false) {
    app.use((req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`);
      });
      next();
    });
  }

  // Đặt health trước mọi rate limit để probe của Docker/nginx không bao giờ bị chặn
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const publicLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: deps.apiRateLimitMax ?? 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Quá nhiều yêu cầu từ IP này, vui lòng thử lại sau 15 phút.',
      },
    } satisfies ApiError,
  });

  // Route đã đăng nhập tính hạn mức riêng theo user id để nhân viên kiểm kho không chạm trần công khai
  const userLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: deps.userRateLimitMax ?? 3000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => `user:${(req as AuthenticatedRequest).authUser!.id}`,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Tài khoản gửi quá nhiều yêu cầu, vui lòng thử lại sau 15 phút.',
      },
    } satisfies ApiError,
  });

  app.use(express.json({ limit: '1mb' }));

  app.use('/api/catalog', publicLimiter, createCatalogRouter(deps.catalogService));
  app.use('/api/arte', publicLimiter, createArteRouter(deps.arteService));
  app.use('/api/gimmersta', publicLimiter, createGimmerstaRouter(deps.gimmerstaService));
  app.use(
    '/api/auth',
    createAuthRouter({
      authService: deps.authService,
      authMiddleware: deps.authMiddleware,
      ensureMigrated: deps.ensureMigrated,
      publicRateLimiter: publicLimiter,
      userRateLimiter: userLimiter,
    })
  );
  app.use(
    '/api/stocktake',
    createStocktakeRouter({
      stocktakeService: deps.stocktakeService,
      authMiddleware: deps.authMiddleware,
      ensureMigrated: deps.ensureMigrated,
      userRateLimiter: userLimiter,
    })
  );

  app.use('/api', (_req, res) => {
    const body: ApiError = {
      error: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn yêu cầu.' },
    };
    res.status(404).json(body);
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
      const body: ApiError = {
        error: { code: 'INVALID_JSON', message: 'Dữ liệu gửi lên không đúng định dạng JSON.' },
      };
      res.status(400).json(body);
      return;
    }

    const detail = err instanceof Error ? err.message : String(err);
    console.error(`[Server] Lỗi không mong muốn: ${detail}`);
    const body: ApiError = {
      error: { code: 'INTERNAL_ERROR', message: 'Hệ thống gặp lỗi nội bộ, vui lòng thử lại sau.' },
    };
    res.status(500).json(body);
  };
  app.use(errorHandler);

  return app;
}
