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

  it('không đẩy nhầm hàng Ordinaire sang Bonario khi tra công ty lỗi; dùng lại bản đồ cũ cho món đã biết và báo lỗi cho món chưa biết', async () => {
    let clock = 20_000_000;
    let failCompanyLookup = true;
    let stockRows: unknown[] = [
      {
        product_id: [701, 'VB-SOFA-DEMO'],
        location_id: [157, 'ORDAP/Stock'],
        quantity: 5,
        available_quantity: 5,
        product_categ_id: [10, 'VB / SOFA'],
        product_uom_id: [1, 'Cái'],
      },
    ];

    const odoo = createFakeOdoo(async (model, domain) => {
      if (model === 'stock.quant') return stockRows;
      if (model === 'stock.move') return [];
      if (model === 'product.product') {
        if (JSON.stringify(domain).includes('Discontinued')) return [];
        if (failCompanyLookup) throw new Error('Odoo 429 during company lookup');
        return [
          { id: 701, company_id: [2, 'Ordinaire'] },
          { id: 702, company_id: false },
        ];
      }
      return [];
    });

    const service = createCatalogService({
      odoo,
      now: () => clock,
      warn: () => {},
    });

    // Lần đầu tiên mà tra công ty lỗi và chưa từng biết món 701 -> phải coi là lỗi, không rơi nhầm sang Bonario
    await expect(service.getCatalog()).rejects.toThrow(/429/);

    // Tra thành công: 701 là Ordinaire, 702 có company_id=false là chưa gắn -> về Bonario
    failCompanyLookup = false;
    stockRows = [
      {
        product_id: [701, 'VB-SOFA-DEMO'],
        location_id: [157, 'ORDAP/Stock'],
        quantity: 5,
        available_quantity: 5,
        product_categ_id: [10, 'VB / SOFA'],
        product_uom_id: [1, 'Cái'],
      },
      {
        product_id: [702, 'UNASSIGNED-DEMO'],
        location_id: [157, 'ORDAP/Stock'],
        quantity: 3,
        available_quantity: 3,
        product_categ_id: [10, 'VB / SOFA'],
        product_uom_id: [1, 'Cái'],
      },
    ];
    const warm = await service.getCatalog();
    expect(warm.stale).toBe(false);
    expect(warm.items.find(i => i.productId === 701)?.company).toBe('ordinaire');
    expect(warm.items.find(i => i.productId === 702)?.company).toBe('bonario');

    // Hết TTL, tra công ty lỗi nhưng mọi món đều đã biết từ lần trước -> giữ nguyên đúng công ty cũ
    clock += 6 * 60 * 1000;
    failCompanyLookup = true;
    const reuseKnown = await service.getCatalog();
    expect(reuseKnown.stale).toBe(false);
    expect(reuseKnown.items.find(i => i.productId === 701)?.company).toBe('ordinaire');
    expect(reuseKnown.items.find(i => i.productId === 702)?.company).toBe('bonario');

    // Xuất hiện món mới 703 chưa từng biết mà tra công ty lỗi -> coi lượt tải lỗi để cache trả bản cũ stale=true
    clock += 6 * 60 * 1000;
    stockRows = [
      ...stockRows,
      {
        product_id: [703, 'VB-NEW-ORD-ITEM'],
        location_id: [157, 'ORDAP/Stock'],
        quantity: 7,
        available_quantity: 7,
        product_categ_id: [10, 'VB / SOFA'],
        product_uom_id: [1, 'Cái'],
      },
    ];
    const fallbackStale = await service.getCatalog();
    expect(fallbackStale.stale).toBe(true);
    expect(fallbackStale.items.find(i => i.productId === 703)).toBeUndefined();
    expect(fallbackStale.items.find(i => i.productId === 701)?.company).toBe('ordinaire');
  });
});
