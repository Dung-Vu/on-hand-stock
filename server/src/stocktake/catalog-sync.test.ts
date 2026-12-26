import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCatalogService } from '../catalog/service.ts';
import type { OdooClient } from '../odoo/client.ts';
import { resolveCountSystemQty } from './catalog-sync.ts';

describe('resolveCountSystemQty với bộ đệm SWR thật', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T08:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('không chờ Odoo khi lưu số đếm trong cửa sổ SWR (<15p) và giữ luật so fetchedAt khi stale', async () => {
    let stockQty = 10;
    let delayMs = 0;
    let shouldFail = false;
    let stockCalls = 0;

    const odoo: OdooClient = {
      async searchRead<T = Record<string, unknown>>(model: string, domain: unknown[]): Promise<T[]> {
        if (model === 'stock.quant') {
          stockCalls++;
          if (delayMs > 0) {
            await new Promise(resolve => setTimeout(resolve, delayMs));
          }
          if (shouldFail) throw new Error('Odoo unavailable');
          return [
            {
              product_id: [101, 'BON-DEMO-01'],
              location_id: [165, 'BONAP/Stock'],
              quantity: stockQty,
              available_quantity: stockQty,
              product_categ_id: [1, 'BON / GDT / JP'],
              product_uom_id: [1, 'Roll'],
            },
          ] as T[];
        }
        if (model === 'stock.move') return [];
        if (model === 'product.product') {
          if (JSON.stringify(domain).includes('Discontinued')) return [];
          return [{ id: 101, company_id: [1, 'Bonario'] }] as T[];
        }
        return [];
      },
    };

    const catalogService = createCatalogService({ odoo, warn: () => {} });

    // Làm nóng bộ đệm ở t=0 (qty = 10)
    await catalogService.getCatalog();
    expect(stockCalls).toBe(1);

    // Sau 2 phút (> maxAgeMs 60s, < SWR 15p), Odoo chậm 8 giây -> đếm trả NGAY qty=10 và làm mới ở nền
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    stockQty = 14;
    delayMs = 8_000;

    const immediate = await resolveCountSystemQty(
      catalogService,
      'BONAP',
      101,
      '2026-12-26T07:00:00.000Z',
      () => {}
    );
    expect(immediate).toEqual({ qty: 10, fetchedAt: '2026-12-26T08:00:00.000Z' });
    expect(stockCalls).toBe(2);

    // Sau 8 giây lượt nền hoàn tất -> lần đếm tiếp theo có ngay tồn mới 14
    await vi.advanceTimersByTimeAsync(8_000);
    const afterBg = await resolveCountSystemQty(
      catalogService,
      'BONAP',
      101,
      '2026-12-26T07:00:00.000Z',
      () => {}
    );
    expect(afterBg).toEqual({ qty: 14, fetchedAt: '2026-12-26T08:02:08.000Z' });

    // Lượt nền kế tiếp gặp lỗi -> cache chuyển sang stale=true (fetchedAt 08:02:08)
    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    delayMs = 0;
    shouldFail = true;
    await resolveCountSystemQty(catalogService, 'BONAP', 101, '2026-12-26T07:00:00.000Z', () => {});
    await vi.advanceTimersByTimeAsync(0);

    // Khi stale: fetchedAt (08:02:08) mới hơn mốc DB (08:00:00) -> vẫn dùng 14
    const staleNewer = await resolveCountSystemQty(
      catalogService,
      'BONAP',
      101,
      '2026-12-26T08:00:00.000Z',
      () => {}
    );
    expect(staleNewer).toEqual({ qty: 14, fetchedAt: '2026-12-26T08:02:08.000Z' });

    // Khi stale: fetchedAt (08:02:08) cũ hơn mốc DB (08:03:00) -> giữ số cũ trong DB (trả undefined)
    const staleOlder = await resolveCountSystemQty(
      catalogService,
      'BONAP',
      101,
      '2026-12-26T08:03:00.000Z',
      () => {}
    );
    expect(staleOlder).toBeUndefined();
  });
});
