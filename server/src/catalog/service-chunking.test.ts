import { describe, expect, it } from 'vitest';
import type { OdooClient } from '../odoo/client.ts';
import { createCatalogService } from './service.ts';

function makeStockRows(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    product_id: [1000 + idx, `SKU-${idx}`],
    location_id: [157, 'ORDAP/Stock'],
    quantity: 5,
    available_quantity: 5,
    product_categ_id: [10, 'OTHER / SOFA'],
    product_uom_id: [1, 'Cái'],
  }));
}

describe('catalog company lookup chunking', () => {
  it('gộp 1200 sản phẩm vào đúng 1 lượt gọi Odoo nhờ COMPANY_CHUNK_SIZE=5000', async () => {
    let companyCalls = 0;
    const odoo: OdooClient = {
      async searchRead<T = Record<string, unknown>>(model: string, domain: unknown[]): Promise<T[]> {
        if (model === 'stock.quant') return makeStockRows(1200) as T[];
        if (model === 'stock.move') return [];
        if (model === 'product.product') {
          if (JSON.stringify(domain).includes('Discontinued')) return [];
          companyCalls++;
          const ids = (domain[0] as [string, string, number[]])[2];
          return ids.map(id => ({ id, company_id: [2, 'Ordinaire'] })) as T[];
        }
        return [];
      },
    };

    const service = createCatalogService({ odoo, warn: () => {} });
    const res = await service.getCatalog();
    expect(companyCalls).toBe(1);
    expect(res.items).toHaveLength(1200);
    expect(res.items.every(item => item.company === 'ordinaire')).toBe(true);
  });

  it('khi vượt quá 1 chunk, chạy song song tối đa 3 lượt cùng lúc', async () => {
    let active = 0;
    let peak = 0;
    let totalCompanyCalls = 0;

    const odoo: OdooClient = {
      async searchRead<T = Record<string, unknown>>(model: string, domain: unknown[]): Promise<T[]> {
        if (model === 'stock.quant') return makeStockRows(14) as T[];
        if (model === 'stock.move') return [];
        if (model === 'product.product') {
          if (JSON.stringify(domain).includes('Discontinued')) return [];
          totalCompanyCalls++;
          active++;
          peak = Math.max(peak, active);
          await new Promise(resolve => setTimeout(resolve, 15));
          active--;
          const ids = (domain[0] as [string, string, number[]])[2];
          return ids.map(id => ({ id, company_id: [1, 'Bonario'] })) as T[];
        }
        return [];
      },
    };

    // 14 sản phẩm với chunkSize=2 -> 7 chunk, phải chạy song song (peak > 1) nhưng không quá 3
    const service = createCatalogService({ odoo, companyChunkSize: 2, warn: () => {} });
    const res = await service.getCatalog();
    expect(totalCompanyCalls).toBe(7);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(3);
    expect(res.items).toHaveLength(14);
  });
});
