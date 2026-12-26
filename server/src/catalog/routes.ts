import { Router } from 'express';
import type { ApiError, CatalogResponse } from '../../../shared/catalog.ts';
import { OdooError } from '../odoo/client.ts';
import type { CatalogService } from './service.ts';

function mapCatalogError(error: unknown): { status: number; retryAfter?: string; body: ApiError } {
  if (error instanceof OdooError) {
    if (error.code === 'ODOO_RATE_LIMIT') {
      return {
        status: 429,
        retryAfter: '120',
        body: {
          error: {
            code: 'ODOO_RATE_LIMIT',
            message: 'Hệ thống tồn kho đang quá tải, vui lòng thử lại sau ít phút.',
          },
        },
      };
    }

    if (error.code === 'ODOO_TIMEOUT') {
      return {
        status: 504,
        body: {
          error: {
            code: 'ODOO_TIMEOUT',
            message: 'Kết nối tới hệ thống tồn kho quá thời gian chờ, vui lòng thử lại.',
          },
        },
      };
    }
  }

  return {
    status: 503,
    body: {
      error: {
        code: 'CATALOG_UNAVAILABLE',
        message: 'Không thể tải dữ liệu tồn kho lúc này, vui lòng thử lại sau.',
      },
    },
  };
}

export function createCatalogRouter(service: CatalogService): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    try {
      const { items, fetchedAt, stale } = await service.getCatalog({ forceRefresh });
      const body: CatalogResponse = { items, fetchedAt, stale };
      res.json(body);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error(`[Catalog] Lỗi tải dữ liệu từ Odoo: ${detail}`);

      const mapped = mapCatalogError(error);
      if (mapped.retryAfter) {
        res.setHeader('Retry-After', mapped.retryAfter);
      }
      res.status(mapped.status).json(mapped.body);
    }
  });

  return router;
}
