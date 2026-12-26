import { describe, expect, it } from 'vitest';
import type { OdooClient } from '../odoo/client.ts';
import { createCatalogService } from './service.ts';

function createFakeOdoo(onCall: (model: string, domain: unknown[]) => Promise<unknown[]>): OdooClient {
  return {
    async searchRead<T = Record<string, unknown>>(model: string, domain: unknown[]): Promise<T[]> {
      return (await onCall(model, domain)) as T[];
    },
  };
}

describe('createCatalogService', () => {
  it('tải song song 3 nguồn, gộp monitorVariantIds, cảnh báo hàng không có công ty và giữ giới hạn refresh 15s', async () => {
    let clock = 10_000_000;
    let stockFetchCount = 0;
    const warnings: string[] = [];

    const odoo = createFakeOdoo(async (model, domain) => {
      if (model === 'stock.quant') {
        stockFetchCount++;
        return [
          {
            product_id: [501, 'BON-DEMO-01'],
            location_id: [165, 'BONAP/Stock'],
            quantity: 20,
            available_quantity: 20,
            product_categ_id: [1, 'BON / GDT / JP'],
            product_uom_id: [1, 'Roll'],
          },
          {
            product_id: [502, 'UNMAPPED-01'],
            location_id: [157, 'ORDAP/Stock'],
            quantity: 3,
            available_quantity: 3,
            product_categ_id: [2, 'MISC / OTHER'],
            product_uom_id: [2, 'Cái'],
          },
        ];
      }
      if (model === 'stock.move') {
        return [
          {
            product_id: [503, 'F-ORD-DEMO-INC'],
            location_dest_id: [8, 'Incoming'],
            product_qty: 12,
            product_uom: [3, 'm'],
            state: 'assigned',
            date: '2026-09-10 18:00:00',
          },
        ];
      }
      if (model === 'product.product') {
        const firstTerm = JSON.stringify(domain);
        if (firstTerm.includes('Discontinued')) {
          return [];
        }
        return [
          { id: 502, company_id: [9, 'Other Company Ltd'] },
          { id: 503, company_id: [2, 'Ordinaire'] },
        ];
      }
      return [];
    });

    const service = createCatalogService({
      odoo,
      monitorVariantIds: [501],
      now: () => clock,
      warn: msg => warnings.push(msg),
    });

    const first = await service.getCatalog();
    expect(stockFetchCount).toBe(1);
    expect(first.stale).toBe(false);
    expect(first.items).toHaveLength(2);
    expect(first.items.find(i => i.productId === 501)?.discontinued).toBe(true);
    expect(first.items.find(i => i.productId === 503)?.incoming).toEqual({
      qty: 12,
      date: '2026-09-11',
    });
    expect(warnings).toEqual(['[Catalog] Bỏ qua 1 sản phẩm không thuộc công ty nào']);

    // Refresh trong vòng 15 giây vẫn trả số đệm, không gọi lại Odoo
    clock += 10_000;
    const withinCooldown = await service.getCatalog({ forceRefresh: true });
    expect(stockFetchCount).toBe(1);
    expect(withinCooldown.fetchedAt).toBe(first.fetchedAt);

    // Sau 15 giây cho phép gọi lại Odoo
    clock += 6_000;
    const afterCooldown = await service.getCatalog({ forceRefresh: true });
    expect(stockFetchCount).toBe(2);
    expect(afterCooldown.fetchedAt).not.toBe(first.fetchedAt);
  });
});
