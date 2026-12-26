import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { GimmerstaService } from './service.ts';

export function createGimmerstaRouter(service: GimmerstaService): Router {
  const router = Router();

  const limiter = rateLimit({
    windowMs: 60000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Quá nhiều yêu cầu tra cứu. Vui lòng thử lại sau.',
    },
  });

  router.get('/stock', limiter, async (req, res) => {
    try {
      const data = await service.lookup(req.query.product);
      res.json({ success: true, data });
    } catch (err) {
      const candidate = err as { code?: string; status?: number } | null;
      const code = typeof candidate?.code === 'string' ? candidate.code : 'UPSTREAM_ERROR';
      const status = typeof candidate?.status === 'number' ? candidate.status : 503;
      // Không ghi log cookie, mật khẩu, HTML upstream hay URL người dùng nhập
      console.error(`[Gimmersta stock] code=${code} status=${status}`);
      res.status(status).json({ success: false, code, error: 'Không thể tra cứu Gimmersta' });
    }
  });

  return router;
}
