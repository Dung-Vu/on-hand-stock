import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  type ArteService,
  validateAmount,
  validateBatch,
  validateReference,
} from './service.ts';

function sanitizeLog(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\x00-\x1f\x7f]/g, '')
    .slice(0, 100);
}

function extractErrorInfo(err: unknown): { status: number; code: string; message: string } {
  const candidate = err as { status?: number; code?: string; message?: string } | null;
  return {
    status: typeof candidate?.status === 'number' ? candidate.status : 503,
    code: typeof candidate?.code === 'string' ? candidate.code : 'UPSTREAM_ERROR',
    message: typeof candidate?.message === 'string' ? candidate.message : '',
  };
}

export function createArteRouter(service: ArteService): Router {
  const router = Router();

  const batchesLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: 'Quá nhiều yêu cầu tìm kiếm lô hàng ARTE. Vui lòng thử lại sau 1 phút.',
      code: 'RATE_LIMITED',
    },
  });

  const checkLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: 'Quá nhiều yêu cầu kiểm tra tồn kho ARTE. Vui lòng thử lại sau 1 phút.',
      code: 'RATE_LIMITED',
    },
  });

  router.get('/batches', batchesLimiter, async (req, res) => {
    const reference = validateReference(req.query.reference);
    if (!reference) {
      res.status(400).json({
        success: false,
        error:
          'Mã sản phẩm không hợp lệ (chỉ chấp nhận chữ cái, số, dấu chấm, gạch ngang, gạch chéo, tối đa 40 ký tự)',
        code: 'INVALID_REFERENCE',
      });
      return;
    }

    try {
      const data = await service.getBatches(reference);
      res.status(200).json({ success: true, data });
    } catch (err) {
      const { status, code, message } = extractErrorInfo(err);
      console.error(
        `[ARTE /batches error] reference="${sanitizeLog(reference)}" code=${code} status=${status} message=${sanitizeLog(message)}`
      );
      res.status(status).json({
        success: false,
        error: message || 'Lỗi kiểm tra danh sách lô hàng từ ARTE',
        code,
      });
    }
  });

  router.post('/check', checkLimiter, async (req, res) => {
    const body = (req.body ?? {}) as {
      reference?: unknown;
      batch?: unknown;
      amount?: unknown;
    };

    const reference = validateReference(body.reference);
    if (!reference) {
      res.status(400).json({
        success: false,
        error: 'Mã sản phẩm không hợp lệ',
        code: 'INVALID_INPUT',
      });
      return;
    }

    const batch =
      body.batch === undefined || body.batch === null || body.batch === ''
        ? ''
        : validateBatch(body.batch);
    if (batch === null) {
      res.status(400).json({
        success: false,
        error:
          'Lô hàng không hợp lệ (chỉ chấp nhận chữ cái, số, dấu chấm, gạch ngang, gạch dưới, gạch chéo, tối đa 60 ký tự)',
        code: 'INVALID_INPUT',
      });
      return;
    }

    const amount = validateAmount(body.amount);
    if (amount === null) {
      res.status(400).json({
        success: false,
        error: 'Số lượng phải là số lớn hơn 0 và nhỏ hơn hoặc bằng 100,000',
        code: 'INVALID_INPUT',
      });
      return;
    }

    try {
      const data = await service.checkStock(reference, batch, amount);
      res.status(200).json({ success: true, data });
    } catch (err) {
      const { status, code, message } = extractErrorInfo(err);
      console.error(
        `[ARTE /check error] ref="${sanitizeLog(reference)}" batch="${sanitizeLog(batch)}" amount=${amount} code=${code} status=${status} message=${sanitizeLog(message)}`
      );
      res.status(status).json({
        success: false,
        error: message || 'Lỗi kiểm tra tồn kho từ ARTE',
        code,
      });
    }
  });

  return router;
}
