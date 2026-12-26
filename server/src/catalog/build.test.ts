import { describe, expect, it } from 'vitest';
import { buildCatalog } from './build.ts';
import { computeStockStatus, toVietnamDate } from './rules.ts';

describe('catalog rules and buildCatalog', () => {
  it('đổi thời gian UTC của Odoo sang ngày Việt Nam (+7)', () => {
    expect(toVietnamDate('2026-06-10 16:59:59')).toBe('2026-06-10');
    expect(toVietnamDate('2026-06-10 17:00:00')).toBe('2026-06-11');
    expect(toVietnamDate('2026-06-10')).toBe('2026-06-10');
    expect(toVietnamDate(null)).toBeNull();
  });

  it('tính trạng thái theo đúng thứ tự ưu tiên và đơn vị không phân biệt hoa thường', () => {
    expect(computeStockStatus(0, 0, 5, 'm')).toBe('incoming');
    expect(computeStockStatus(0, 0, 0, 'm')).toBe('out');
    expect(computeStockStatus(12, 0, 0, 'm')).toBe('held');
    expect(computeStockStatus(10, 10, 0, 'M')).toBe('low');
    expect(computeStockStatus(10, 10, 0, 'ROLL')).toBe('low');
    expect(computeStockStatus(10, 10, 0, 'Cuộn')).toBe('low');
    expect(computeStockStatus(20, 5, 0, 'm2')).toBe('low');
    expect(computeStockStatus(20, 6, 0, 'm2')).toBe('in');
    expect(computeStockStatus(3, 1, 0, 'Cái')).toBe('in');
  });

  it('gộp vị trí, bỏ đuôi /Stock, bỏ tiền tố công ty và lọc sản phẩm ẩn', () => {
    const result = buildCatalog({
      stock: [
        {
          product_id: [1001, 'BON-SAMPLE-A'],
          location_id: [165, 'BONAP/Stock'],
          quantity: 12.1234,
          available_quantity: 10,
          lot_id: [1, 'LOT-B'],
          product_categ_id: [10, 'BON / GDT / JP'],
          product_uom_id: [1, 'Roll'],
        },
        {
          product_id: [1001, 'BON-SAMPLE-A'],
          location_id: [165, 'BONAP/Stock'],
          quantity: 3,
          available_quantity: 2,
          lot_id: [2, 'LOT-A'],
          product_categ_id: [10, 'BON / GDT / JP'],
          product_uom_id: [1, 'Roll'],
        },
        {
          product_id: [1002, 'F-Khăn tay (Mẫu) Demo'],
          location_id: [165, 'BONAP/Stock'],
          quantity: 5,
          available_quantity: 5,
          product_categ_id: [10, 'BON / GDT / JP'],
        },
        {
          product_id: [1003, 'F-DACINCO-DEMO'],
          location_id: [173, 'ACENB/Stock'],
          quantity: 8,
          available_quantity: 8,
          product_categ_id: [11, 'BON / NVL / VAIREM'],
        },
        {
          product_id: [1004, 'F-DEMO-CURTAIN'],
          location_id: [173, 'ACENB/Stock'],
          quantity: 15,
          available_quantity: 15,
          product_categ_id: [11, 'BON / NVL / VAIREM'],
          product_uom_id: [2, 'm'],
        },
        {
          product_id: [2001, 'ORD-CHAIR-DEMO'],
          location_id: [157, 'ORDAP/Stock'],
          quantity: 2,
          available_quantity: 2,
          product_categ_id: [20, 'ORD / FURNITURE / CHAIR'],
          product_uom_id: [3, 'Cái'],
        },
        {
          product_id: [2001, 'ORD-CHAIR-DEMO'],
          location_id: [261, 'ORDAP/Stock'],
          quantity: 3,
          available_quantity: 3,
          product_categ_id: [20, 'ORD / FURNITURE / CHAIR'],
          product_uom_id: [3, 'Cái'],
        },
        {
          product_id: [9998, 'NO-COMPANY-DEMO'],
          location_id: [157, 'ORDAP/Stock'],
          quantity: 6,
          available_quantity: 6,
          product_categ_id: [30, 'OTHER / MISC'],
          product_uom_id: [3, 'Cái'],
        },
        {
          product_id: [9999, 'FOREIGN-COMPANY-DEMO'],
          location_id: [157, 'ORDAP/Stock'],
          quantity: 4,
          available_quantity: 4,
          product_categ_id: [30, 'OTHER / MISC'],
          product_uom_id: [3, 'Cái'],
          product_company_name: 'Third Party Corp',
        },
      ],
      incoming: [],
      discontinuedIds: new Set([1001]),
    });

    expect(result.unmatchedCount).toBe(1);
    expect(result.items).toEqual([
      {
        key: 'ACENB|NVL / VAIREM|1004',
        productId: 1004,
        name: 'F-DEMO-CURTAIN',
        company: 'bonario',
        warehouse: 'ACENB',
        category: 'NVL / VAIREM',
        unit: 'm',
        onHand: 15,
        available: 15,
        incoming: null,
        lots: [],
        discontinued: false,
        status: 'in',
      },
      {
        key: 'BONAP|GDT / JP|1001',
        productId: 1001,
        name: 'BON-SAMPLE-A',
        company: 'bonario',
        warehouse: 'BONAP',
        category: 'GDT / JP',
        unit: 'Roll',
        onHand: 15.123,
        available: 12,
        incoming: null,
        lots: ['LOT-A', 'LOT-B'],
        discontinued: true,
        status: 'in',
      },
      {
        key: 'ORDAP|OTHER / MISC|9998',
        productId: 9998,
        name: 'NO-COMPANY-DEMO',
        company: 'bonario',
        warehouse: 'ORDAP',
        category: 'OTHER / MISC',
        unit: 'Cái',
        onHand: 6,
        available: 6,
        incoming: null,
        lots: [],
        discontinued: false,
        status: 'in',
      },
      {
        key: 'ORDAP|FURNITURE / CHAIR|2001',
        productId: 2001,
        name: 'ORD-CHAIR-DEMO',
        company: 'ordinaire',
        warehouse: 'ORDAP',
        category: 'FURNITURE / CHAIR',
        unit: 'Cái',
        onHand: 5,
        available: 5,
        incoming: null,
        lots: [],
        discontinued: false,
        status: 'in',
      },
    ]);
  });

  it('gộp hàng đang về theo đợt sớm nhất và đưa vải chưa có tồn vào Kho Vải', () => {
    const result = buildCatalog({
      stock: [
        {
          product_id: [3001, 'F-SF-DEMO-A'],
          location_id: [217, 'Kho Vải'],
          quantity: 5,
          available_quantity: 5,
          product_categ_id: [40, 'BON / NVL / VAISOFA'],
          product_uom_id: [2, 'm'],
        },
      ],
      incoming: [
        {
          product_id: [3001, 'F-SF-DEMO-A'],
          incoming_qty: 10,
          incoming_date: '2026-08-05 18:00:00',
          product_uom: [2, 'm'],
          product_company_name: 'Bonario Vietnam',
        },
        {
          product_id: [3001, 'F-SF-DEMO-A'],
          incoming_qty: 4,
          incoming_date: '2026-08-06 02:00:00',
          product_uom: [2, 'm'],
          product_company_name: 'Bonario Vietnam',
        },
        {
          product_id: [3001, 'F-SF-DEMO-A'],
          incoming_qty: 99,
          incoming_date: '2026-08-10 02:00:00',
          product_uom: [2, 'm'],
          product_company_name: 'Bonario Vietnam',
        },
        {
          product_id: [3002, 'F-ORD-DEMO-B'],
          incoming_qty: 25,
          incoming_date: '2026-08-01 10:00:00',
          product_uom: [2, 'm'],
          product_company_name: 'Ordinaire Co',
        },
      ],
      discontinuedIds: [],
    });

    expect(result.items).toEqual([
      {
        key: 'Kho Vải|NVL / VAISOFA|3001',
        productId: 3001,
        name: 'F-SF-DEMO-A',
        company: 'bonario',
        warehouse: 'Kho Vải',
        category: 'NVL / VAISOFA',
        unit: 'm',
        onHand: 5,
        available: 5,
        incoming: { qty: 14, date: '2026-08-06' },
        lots: [],
        discontinued: false,
        status: 'low',
      },
      {
        key: 'Kho Vải|Vải Incoming|3002',
        productId: 3002,
        name: 'F-ORD-DEMO-B',
        company: 'ordinaire',
        warehouse: 'Kho Vải',
        category: 'Vải Incoming',
        unit: 'm',
        onHand: 0,
        available: 0,
        incoming: { qty: 25, date: '2026-08-01' },
        lots: [],
        discontinued: false,
        status: 'incoming',
      },
    ]);
  });
});
