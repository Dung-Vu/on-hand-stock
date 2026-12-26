import { describe, expect, it } from 'vitest';
import type { SheetLine } from '@shared/stocktake';
import {
  clearPendingMap,
  mergePendingLines,
  pendingStorageKey,
  pendingToPatchBody,
  readPendingMap,
  removePendingEntry,
  upsertPendingEntry,
} from './pending';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    size: () => store.size,
  };
}

describe('pending (hàng đợi số đếm và ghi chú chưa gửi được)', () => {
  it('tách riêng theo từng phiếu và từng tài khoản', () => {
    const mem = createMemoryStorage();
    expect(pendingStorageKey(5, 10)).toBe('stocktake_pending:5:10');

    upsertPendingEntry(5, 10, { productId: 101, countedQty: 8 }, mem);
    upsertPendingEntry(5, 11, { productId: 101, countedQty: 10 }, mem);
    upsertPendingEntry(6, 10, { productId: 202, countedQty: 3 }, mem);

    expect(Object.keys(readPendingMap(5, 10, mem))).toEqual(['101']);
    expect(readPendingMap(5, 10, mem)[101]?.countedQty).toBe(8);
    expect(readPendingMap(5, 11, mem)[101]?.countedQty).toBe(10);
    expect(readPendingMap(6, 10, mem)[202]?.countedQty).toBe(3);
  });

  it('phân biệt rõ chỉ sửa ghi chú (không gửi countedQty) và chỉ lưu số đếm', () => {
    const mem = createMemoryStorage();
    upsertPendingEntry(5, 10, { productId: 101, note: 'Trưng showroom' }, mem);
    const noteOnly = readPendingMap(5, 10, mem)[101]!;
    expect('countedQty' in noteOnly).toBe(false);
    expect(pendingToPatchBody(noteOnly)).toEqual({ note: 'Trưng showroom' });

    upsertPendingEntry(5, 10, { productId: 102, countedQty: 7 }, mem);
    const countOnly = readPendingMap(5, 10, mem)[102]!;
    expect('note' in countOnly).toBe(false);
    expect(pendingToPatchBody(countOnly)).toEqual({ countedQty: 7 });
  });

  it('gộp đúng khi một món vừa có số đếm vừa sửa ghi chú lúc mất mạng', () => {
    const mem = createMemoryStorage();
    upsertPendingEntry(5, 10, { productId: 101, countedQty: 5 }, mem);
    upsertPendingEntry(5, 10, { productId: 101, note: 'Thiếu 1 cái' }, mem);

    const combined = readPendingMap(5, 10, mem)[101]!;
    expect(pendingToPatchBody(combined)).toEqual({ countedQty: 5, note: 'Thiếu 1 cái' });

    // Ngược lại: sửa ghi chú trước, sửa số đếm sau vẫn giữ ghi chú.
    upsertPendingEntry(5, 10, { productId: 102, note: 'Hàng mới về' }, mem);
    upsertPendingEntry(5, 10, { productId: 102, countedQty: 12 }, mem);
    expect(pendingToPatchBody(readPendingMap(5, 10, mem)[102]!)).toEqual({
      countedQty: 12,
      note: 'Hàng mới về',
    });
  });

  it('xoá key khỏi localStorage khi gửi hết món chưa lưu', () => {
    const mem = createMemoryStorage();
    upsertPendingEntry(5, 10, { productId: 101, countedQty: 4 }, mem);
    expect(mem.size()).toBe(1);

    removePendingEntry(5, 10, 101, mem);
    expect(readPendingMap(5, 10, mem)).toEqual({});
    expect(mem.size()).toBe(0);

    upsertPendingEntry(5, 10, { productId: 102, countedQty: 1 }, mem);
    clearPendingMap(5, 10, mem);
    expect(mem.size()).toBe(0);
  });

  it('gộp ghi chú chờ gửi không làm thay đổi số đếm hay người đếm của dòng đã đếm', () => {
    const serverLines: SheetLine[] = [
      {
        productId: 101,
        name: 'Ghế mẫu',
        category: 'GHẾ',
        company: 'ordinaire',
        unit: 'Units',
        systemQty: 10,
        countedQty: 9,
        difference: -1,
        note: '',
        countedBy: 'thukho',
        countedAt: '2026-12-26T06:00:00Z',
      },
      {
        productId: 102,
        name: 'Bàn mẫu',
        category: 'BÀN',
        company: 'ordinaire',
        unit: 'Set',
        systemQty: 4,
        countedQty: null,
        difference: null,
        note: '',
        countedBy: null,
        countedAt: null,
      },
    ];
    const merged = mergePendingLines(
      serverLines,
      {
        101: { productId: 101, note: 'Đang trưng bày', updatedAt: '2026-12-26T08:00:00Z' },
        102: { productId: 102, countedQty: 6, note: 'Dư 2 bộ', updatedAt: '2026-12-26T08:05:00Z' },
      },
      'lan.kho'
    );
    expect(merged[0]?.countedQty).toBe(9);
    expect(merged[0]?.difference).toBe(-1);
    expect(merged[0]?.countedBy).toBe('thukho');
    expect(merged[0]?.note).toBe('Đang trưng bày');

    expect(merged[1]?.countedQty).toBe(6);
    expect(merged[1]?.difference).toBe(2);
    expect(merged[1]?.countedBy).toBe('lan.kho');
    expect(merged[1]?.note).toBe('Dư 2 bộ');
  });
});
