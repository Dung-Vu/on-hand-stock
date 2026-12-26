import { describe, expect, it } from 'vitest';
import type { OdooClient, SearchReadOptions } from '../odoo/client.ts';
import { createCatalogService } from './service.ts';

function createFakeOdoo(
  onCall: (model: string, domain: unknown[], options?: SearchReadOptions) => Promise<unknown[]>
): OdooClient {
  return {
    async searchRead<T = Record<string, unknown>>(
      model: string,
      domain: unknown[],
      options?: SearchReadOptions
    ): Promise<T[]> {
      return (await onCall(model, domain, options)) as T[];
    },
  };
}

function quant(id: number, name: string, loc: [number, string], categ: [number, string], qty = 5) {
  return {
    product_id: [id, name],
    location_id: loc,
    quantity: qty,
    available_quantity: qty,
    product_categ_id: categ,
    product_uom_id: [1, 'Cái'],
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
          { id: 501, company_id: [1, 'Bonario'] },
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
    let stockRows: unknown[] = [quant(701, 'SOFA-DEMO', [157, 'ORDAP/Stock'], [10, 'OTHER / SOFA'], 5)];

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
      quant(701, 'SOFA-DEMO', [157, 'ORDAP/Stock'], [10, 'OTHER / SOFA'], 5),
      quant(702, 'UNASSIGNED-DEMO', [157, 'ORDAP/Stock'], [10, 'OTHER / SOFA'], 3),
    ];
    const warm = await service.getCatalog();
    expect(warm.stale).toBe(false);
    expect(warm.items.find(i => i.productId === 701)?.company).toBe('ordinaire');
    expect(warm.items.find(i => i.productId === 702)?.company).toBe('bonario');

    // Hết cửa sổ SWR (>= 15p), tra công ty lỗi nhưng mọi món đều đã biết từ lần trước -> giữ nguyên đúng công ty cũ
    clock += 16 * 60 * 1000;
    failCompanyLookup = true;
    const reuseKnown = await service.getCatalog();
    expect(reuseKnown.stale).toBe(false);
    expect(reuseKnown.items.find(i => i.productId === 701)?.company).toBe('ordinaire');
    expect(reuseKnown.items.find(i => i.productId === 702)?.company).toBe('bonario');

    // Xuất hiện món mới 703 chưa từng biết mà tra công ty lỗi -> coi lượt tải lỗi để cache trả bản cũ stale=true
    clock += 16 * 60 * 1000;
    stockRows = [
      ...stockRows,
      quant(703, 'NEW-SOFA-DEMO', [157, 'ORDAP/Stock'], [10, 'OTHER / SOFA'], 7),
    ];
    const fallbackStale = await service.getCatalog();
    expect(fallbackStale.stale).toBe(true);
    expect(fallbackStale.items.find(i => i.productId === 703)).toBeUndefined();
    expect(fallbackStale.items.find(i => i.productId === 701)?.company).toBe('ordinaire');
  });

  it('truyền active_test=false khi tra công ty và Discontinued; id Odoo không trả về được cảnh báo, dùng bản đồ cũ hoặc coi là không rõ', async () => {
    let clock = 30_000_000;
    const warnings: string[] = [];
    const seenContexts: Array<{ kind: string; context?: Record<string, unknown> }> = [];
    let omitId801 = false;

    const odoo = createFakeOdoo(async (model, domain, options) => {
      if (model === 'stock.quant') {
        return [
          quant(801, 'ARCHIVED-ORD-ITEM', [157, 'ORDAP/Stock'], [10, 'OTHER / SOFA'], 4),
          quant(802, 'MISSING-ON-ODOO', [157, 'ORDAP/Stock'], [10, 'OTHER / SOFA'], 2),
        ];
      }
      if (model === 'stock.move') return [];
      if (model === 'product.product') {
        if (JSON.stringify(domain).includes('Discontinued')) {
          seenContexts.push({ kind: 'discontinued', context: options?.context });
          return [{ id: 801 }];
        }
        seenContexts.push({ kind: 'company', context: options?.context });
        // Chỉ trả 801 khi không bị bỏ qua; 802 cố tình không xuất hiện trong kết quả Odoo
        return omitId801 ? [] : [{ id: 801, company_id: [2, 'Ordinaire'] }];
      }
      return [];
    });

    const service = createCatalogService({
      odoo,
      now: () => clock,
      warn: msg => warnings.push(msg),
    });

    const first = await service.getCatalog();
    expect(seenContexts).toEqual([
      { kind: 'discontinued', context: { active_test: false } },
      { kind: 'company', context: { active_test: false } },
    ]);
    // 801 được nhận là Ordinaire + discontinued; 802 không có trong kết quả Odoo nên coi là không rõ (không rơi sang Bonario)
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({
      productId: 801,
      company: 'ordinaire',
      discontinued: true,
    });
    expect(warnings.some(w => w.includes('không trả về'))).toBe(true);

    // Lượt sau (>= 15p) Odoo không trả cả 801 -> 801 vẫn dùng lại bản đồ công ty lần trước (Ordinaire)
    clock += 16 * 60 * 1000;
    omitId801 = true;
    const second = await service.getCatalog();
    expect(second.items).toHaveLength(1);
    expect(second.items[0]).toMatchObject({ productId: 801, company: 'ordinaire' });
  });
});
