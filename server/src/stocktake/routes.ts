import { Router, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { ApiError } from '../../../shared/catalog.ts';
import {
  DB_UNAVAILABLE_BODY,
  type AuthMiddleware,
  type AuthenticatedRequest,
} from '../auth/middleware.ts';
import { isDbUnavailableError } from '../db/pool.ts';
import { StocktakeError, type StocktakeService } from './service.ts';

const createSheetSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  warehouse: z.string().trim().min(1).max(100),
});

const countedQtySchema = z
  .number()
  .finite()
  .min(0)
  .max(999_999_999.999)
  .refine(value => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6);

const updateLineSchema = z
  .object({
    countedQty: countedQtySchema.nullable().optional(),
    note: z.string().max(1000).optional(),
  })
  .refine(data => data.countedQty !== undefined || data.note !== undefined);

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function sendApiError(res: Response, status: number, code: string, message: string): void {
  const body: ApiError = { error: { code, message } };
  res.status(status).json(body);
}

function handleStocktakeError(res: Response, error: unknown): boolean {
  if (error instanceof StocktakeError) {
    sendApiError(res, error.status, error.code, error.message);
    return true;
  }
  if (isDbUnavailableError(error)) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`[Stocktake] Lỗi kết nối DB: ${detail}`);
    res.status(503).json(DB_UNAVAILABLE_BODY);
    return true;
  }
  return false;
}

export function createStocktakeRouter(deps: {
  stocktakeService: StocktakeService;
  authMiddleware: AuthMiddleware;
  ensureMigrated: () => Promise<void>;
  userRateLimiter?: RequestHandler;
}): Router {
  const router = Router();
  const { authenticate, requireAdmin } = deps.authMiddleware;

  router.use(authenticate);
  if (deps.userRateLimiter) {
    router.use(deps.userRateLimiter);
  }

  router.get('/sheets', async (_req, res, next) => {
    try {
      await deps.ensureMigrated();
      res.json(await deps.stocktakeService.listSheets());
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.post('/sheets', async (req, res, next) => {
    const parsed = createSheetSchema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(
        res,
        400,
        'INVALID_INPUT',
        'Tháng phải theo dạng YYYY-MM và tên kho không được để trống.'
      );
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      const { sheet, created } = await deps.stocktakeService.createSheet(parsed.data, actor.id);
      res.status(created ? 201 : 200).json(sheet);
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.get('/sheets/:id', async (req, res, next) => {
    const sheetId = parsePositiveInt(req.params.id);
    if (!sheetId) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã phiếu kiểm kho không hợp lệ.');
      return;
    }

    try {
      await deps.ensureMigrated();
      res.json(await deps.stocktakeService.getSheet(sheetId));
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.post('/sheets/:id/refresh', async (req, res, next) => {
    const sheetId = parsePositiveInt(req.params.id);
    if (!sheetId) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã phiếu kiểm kho không hợp lệ.');
      return;
    }

    try {
      await deps.ensureMigrated();
      res.json(await deps.stocktakeService.refreshSheet(sheetId));
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.put('/sheets/:id/lines/:productId', async (req, res, next) => {
    const sheetId = parsePositiveInt(req.params.id);
    const productId = parsePositiveInt(req.params.productId);
    if (!sheetId || !productId) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã phiếu hoặc mã sản phẩm không hợp lệ.');
      return;
    }

    const parsed = updateLineSchema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(
        res,
        400,
        'INVALID_INPUT',
        'Số đếm phải >= 0, tối đa 3 chữ số thập phân (hoặc null để xoá số đếm).'
      );
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      const line = await deps.stocktakeService.updateLine(
        sheetId,
        productId,
        parsed.data,
        actor.id
      );
      res.json(line);
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.post('/sheets/:id/lock', async (req, res, next) => {
    const sheetId = parsePositiveInt(req.params.id);
    if (!sheetId) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã phiếu kiểm kho không hợp lệ.');
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      const summary = await deps.stocktakeService.lockSheet(sheetId, actor.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json(summary);
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.post('/sheets/:id/unlock', requireAdmin, async (req, res, next) => {
    const sheetId = parsePositiveInt(req.params.id);
    if (!sheetId) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã phiếu kiểm kho không hợp lệ.');
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      const summary = await deps.stocktakeService.unlockSheet(sheetId, actor.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json(summary);
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  router.delete('/sheets/:id', requireAdmin, async (req, res, next) => {
    const sheetId = parsePositiveInt(req.params.id);
    if (!sheetId) {
      sendApiError(res, 400, 'INVALID_INPUT', 'Mã phiếu kiểm kho không hợp lệ.');
      return;
    }

    try {
      await deps.ensureMigrated();
      const actor = (req as AuthenticatedRequest).authUser!;
      await deps.stocktakeService.deleteSheet(sheetId, actor.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(204).end();
    } catch (error) {
      if (!handleStocktakeError(res, error)) next(error);
    }
  });

  return router;
}
