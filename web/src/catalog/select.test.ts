import { describe, expect, it } from 'vitest';
import type { StockItem } from '@shared/catalog';
import {
  findOtherWarehouses,
  foldVietnamese,
  formatCategoryLabel,
  formatLotsCell,
  selectCatalog,
} from './select';

function makeItem(overrides: Partial<StockItem>): StockItem {
  return {
    key: 'KHO-A|GHẾ|1',
    productId: 1,
    name: 'Ghế gỗ sồi',
    company: 'bonario',
    warehouse: 'KHO-A',
    category: 'GHẾ',
    unit: 'Chiếc',
    onHand: 10,
    available: 10,
    incoming: null,
    lots: [],
    discontinued: false,
    status: 'in',
    ...overrides,
  };
}

const FIXTURE: StockItem[] = [
  makeItem({
    key: 'KHO-B|BÀN|101',
    productId: 101,
    name: 'Bàn ăn mặt đá trắng',
    warehouse: 'KHO-B',
    category: 'BÀN',
    onHand: 4,
    available: 3,
    lots: ['L-01', 'L-02', 'L-03'],
  }),
  makeItem({
    key: 'KHO-A|GHẾ|102',
    productId: 102,
    name: 'Ghế ăn bọc vải xanh',
    warehouse: 'KHO-A',
    category: 'GHẾ',
    onHand: 12,
    available: 12,
    lots: ['LOT-99'],
  }),
  makeItem({
    key: 'KHO-A|GHẾ|103',
    productId: 103,
    name: 'Ghế đôn mẫu cũ',
    warehouse: 'KHO-A',
    category: 'GHẾ',
    onHand: 12,
    available: 12,
    discontinued: true,
  }),
  makeItem({
    key: 'Kho Vải|Vải Incoming|104',
    productId: 104,
    name: 'Vải bố sáng màu',
    warehouse: 'Kho Vải',
    category: 'Vải Incoming',
    unit: 'm',
    onHand: 0,
    available: 0,
    incoming: { qty: 120, date: '2027-01-20' },
    status: 'incoming',
  }),
  makeItem({
    key: 'KHO-B|GHẾ|102',
    productId: 102,
    name: 'Ghế ăn bọc vải xanh',
    warehouse: 'KHO-B',
    category: 'GHẾ',
    onHand: 2,
    available: 2,
  }),
  makeItem({
    key: 'ORD-1|ĐÈN|201',
    productId: 201,
    name: 'Đèn sàn đồng',
    company: 'ordinaire',
    warehouse: 'ORD-1',
    category: 'ĐÈN',
    onHand: 5,
    available: 5,
  }),
];

describe('foldVietnamese (bỏ dấu tiếng Việt)', () => {
  it('chuyển chữ có dấu và đ/Đ về chữ thường không dấu', () => {
    expect(foldVietnamese('Ghế Đôn Đẹp')).toBe('ghe don dep');
    expect(foldVietnamese('Đĩa Ăn Cơm 22cm')).toBe('dia an com 22cm');
    expect(foldVietnamese('Vải Đang Về')).toBe('vai dang ve');
  });
});

describe('selectCatalog', () => {
  it('xếp Kho Vải cuối cùng và mở đầu với cột Kho khi chọn Tất cả', () => {
    const res = selectCatalog(FIXTURE, {
      company: 'bonario',
      warehouse: '',
      category: '',
      status: '',
      discontinued: false,
      q: '',
    });

    expect(res.companyTotal).toBe(5);
    expect(res.warehouses.map((w) => w.name)).toEqual(['KHO-A', 'KHO-B', 'Kho Vải']);
    expect(res.columns).toEqual({
      warehouse: true,
      lot: true,
      held: true,
      incoming: true,
      discontinued: true,
    });
  });

  it('ẩn các cột trống khi kho đang xem không có lô, đang giữ, đang về hay ngưng sản xuất', () => {
    const res = selectCatalog(FIXTURE, {
      company: 'ordinaire',
      warehouse: 'ORD-1',
      category: '',
      status: '',
      discontinued: false,
      q: '',
    });

    expect(res.columns).toEqual({
      warehouse: false,
      lot: false,
      held: false,
      incoming: false,
      discontinued: false,
    });
  });

  it('tìm không phân biệt dấu, đ=d, khớp đủ nhiều từ trên cả tên và số lô', () => {
    const byName = selectCatalog(FIXTURE, {
      company: 'bonario',
      warehouse: '',
      category: '',
      status: '',
      discontinued: false,
      q: 'ban da trang',
    });
    expect(byName.visibleItems.map((i) => i.productId)).toEqual([101]);

    const byNameAndLot = selectCatalog(FIXTURE, {
      company: 'bonario',
      warehouse: '',
      category: '',
      status: '',
      discontinued: false,
      q: 'ghe lot-99',
    });
    expect(byNameAndLot.visibleItems.map((i) => i.productId)).toEqual([102]);
  });

  it('đếm số món khớp ở kho khác khi kho hiện tại không có kết quả', () => {
    const res = selectCatalog(FIXTURE, {
      company: 'bonario',
      warehouse: 'KHO-A',
      category: '',
      status: '',
      discontinued: false,
      q: 'ban da',
    });
    expect(res.visibleItems).toHaveLength(0);
    expect(res.otherWarehouseMatches).toBe(1);
  });

  it('nhóm theo category, đổi tên Vải Incoming thành Vải đang về, sắp tồn giảm dần rồi tên', () => {
    const res = selectCatalog(FIXTURE, {
      company: 'bonario',
      warehouse: '',
      category: '',
      status: '',
      discontinued: false,
      q: '',
    });
    expect(formatCategoryLabel('Vải Incoming')).toBe('Vải đang về');
    expect(res.groups.map((g) => g.label)).toEqual(['BÀN', 'GHẾ', 'Vải đang về']);
    const gheGroup = res.groups.find((g) => g.category === 'GHẾ');
    // Cùng tồn 12: "Ghế ăn..." đứng trước "Ghế đôn...", cuối là tồn 2.
    expect(gheGroup?.items.map((i) => i.key)).toEqual([
      'KHO-A|GHẾ|102',
      'KHO-A|GHẾ|103',
      'KHO-B|GHẾ|102',
    ]);
  });

  it('hiển thị 1 lô bằng tên lô, nhiều lô bằng N lô', () => {
    expect(formatLotsCell([])).toBe('');
    expect(formatLotsCell(['A-01'])).toBe('A-01');
    expect(formatLotsCell(['A-01', 'A-02', 'A-03'])).toBe('3 lô');
  });

  it('tìm cùng sản phẩm ở kho khác trong cùng công ty', () => {
    const current = FIXTURE[1]!;
    const others = findOtherWarehouses(FIXTURE, current);
    expect(others.map((i) => i.warehouse)).toEqual(['KHO-B']);
  });
});
