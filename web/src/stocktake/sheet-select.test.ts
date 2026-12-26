import { describe, expect, it } from 'vitest';
import type { SheetLine } from '@shared/stocktake';
import {
  computeDiff,
  computeSheetCounts,
  formatCountInput,
  formatMonthVN,
  formatWarehouseHeading,
  getRecentMonths,
  groupSheetLines,
  parseDecimalInput,
  selectSheetLines,
} from './sheet-select';

function makeLine(overrides: Partial<SheetLine>): SheetLine {
  return {
    productId: 1,
    name: 'Ghế ăn gỗ sồi',
    category: 'DINING CHAIR',
    company: 'ordinaire',
    unit: 'Units',
    systemQty: 10,
    countedQty: null,
    difference: null,
    note: '',
    countedBy: null,
    countedAt: null,
    ...overrides,
  };
}

const LINES: SheetLine[] = [
  makeLine({ productId: 1, name: 'Ghế ăn gỗ sồi', company: 'ordinaire', systemQty: 10 }),
  makeLine({
    productId: 2,
    name: 'Bàn đá trắng',
    company: 'ordinaire',
    systemQty: 5,
    countedQty: 5,
    difference: 0,
  }),
  makeLine({
    productId: 3,
    name: 'Vải lanh màu kem',
    company: 'bonario',
    unit: 'm',
    systemQty: 12.5,
    countedQty: 10.2,
    difference: -2.3,
  }),
];

describe('parseDecimalInput', () => {
  it('nhận cả dấu phẩy lẫn dấu chấm, làm tròn tối đa 3 số lẻ và trả null khi trống', () => {
    expect(parseDecimalInput('')).toEqual({ ok: true, value: null });
    expect(parseDecimalInput('  ')).toEqual({ ok: true, value: null });
    expect(parseDecimalInput('0')).toEqual({ ok: true, value: 0 });
    expect(parseDecimalInput('12,5')).toEqual({ ok: true, value: 12.5 });
    expect(parseDecimalInput('12.75')).toEqual({ ok: true, value: 12.75 });
    expect(parseDecimalInput('3,14159')).toEqual({ ok: true, value: 3.142 });
  });

  it('đọc đúng số hàng nghìn dạng 1.234 và 1.234,5 đồng thời giữ 0.125 và 12.5 là thập phân', () => {
    expect(parseDecimalInput('1.234')).toEqual({ ok: true, value: 1234 });
    expect(parseDecimalInput('1.234,5')).toEqual({ ok: true, value: 1234.5 });
    expect(parseDecimalInput('12.000')).toEqual({ ok: true, value: 12000 });
    expect(parseDecimalInput('1.000.500,25')).toEqual({ ok: true, value: 1000500.25 });
    expect(parseDecimalInput('0.125')).toEqual({ ok: true, value: 0.125 });
    expect(parseDecimalInput('12.5')).toEqual({ ok: true, value: 12.5 });
    expect(parseDecimalInput('12,5')).toEqual({ ok: true, value: 12.5 });
    expect(parseDecimalInput('1234,5')).toEqual({ ok: true, value: 1234.5 });
    expect(formatCountInput(1234)).toBe('1234');
    expect(formatCountInput(1234.5)).toBe('1234,5');
    expect(formatCountInput(0.125)).toBe('0,125');
    expect(formatCountInput(null)).toBe('');
  });

  it('từ chối số âm hoặc chuỗi không hợp lệ', () => {
    expect(parseDecimalInput('-1').ok).toBe(false);
    expect(parseDecimalInput('abc').ok).toBe(false);
    expect(parseDecimalInput('1.2.3').ok).toBe(false);
  });
});

describe('computeSheetCounts & selectSheetLines', () => {
  it('đếm đúng tổng, đã đếm, chưa đếm, lệch, khớp và phát hiện kho có cả hai công ty', () => {
    expect(computeSheetCounts(LINES)).toEqual({
      total: 3,
      counted: 2,
      uncounted: 1,
      different: 1,
      matched: 1,
      hasBothCompanies: true,
    });
    expect(computeDiff(10.2, 12.5)).toBe(-2.3);
    expect(computeDiff(5, 5)).toBe(0);
    expect(computeDiff(null, 5)).toBe(null);
  });

  it('tìm không phân biệt dấu và giữ lại món vừa đếm trong bộ lọc Chưa đếm', () => {
    const searchRes = selectSheetLines(LINES, { q: 'ban da', filter: 'all', company: '' });
    expect(searchRes.map((l) => l.productId)).toEqual([2]);

    const uncountedWithoutSticky = selectSheetLines(LINES, {
      q: '',
      filter: 'uncounted',
      company: '',
    });
    expect(uncountedWithoutSticky.map((l) => l.productId)).toEqual([1]);

    // Món 2 vừa đếm xong phải còn ở lại màn hình khi đang lọc Chưa đếm.
    const uncountedWithSticky = selectSheetLines(LINES, {
      q: '',
      filter: 'uncounted',
      company: '',
      stickyIds: new Set([2]),
    });
    expect(uncountedWithSticky.map((l) => l.productId)).toEqual([1, 2]);
  });

  it('lọc theo trạng thái Lệch, Khớp và Công ty', () => {
    expect(
      selectSheetLines(LINES, { q: '', filter: 'different', company: '' }).map((l) => l.productId)
    ).toEqual([3]);
    expect(
      selectSheetLines(LINES, { q: '', filter: 'matched', company: '' }).map((l) => l.productId)
    ).toEqual([2]);
    expect(
      selectSheetLines(LINES, { q: '', filter: 'all', company: 'bonario' }).map((l) => l.productId)
    ).toEqual([3]);
  });

  it('định dạng tháng, tiêu đề kho và nhóm món theo category', () => {
    expect(formatMonthVN('2026-12')).toBe('12/2026');
    expect(formatWarehouseHeading('ORDST')).toBe('Kho ORDST');
    expect(formatWarehouseHeading('Kho Vải')).toBe('Kho Vải');
    const groups = groupSheetLines(LINES);
    expect(groups.map((g) => g.label)).toEqual(['DINING CHAIR']);
    expect(groups[0]?.counted).toBe(2);
    expect(groups[0]?.items.map((i) => i.productId)).toEqual([2, 1, 3]);
    const months = getRecentMonths(new Date('2027-02-10T05:00:00Z'), 4);
    expect(months).toEqual([
      { value: '2027-02', label: 'Tháng 02/2027' },
      { value: '2027-01', label: 'Tháng 01/2027' },
      { value: '2026-12', label: 'Tháng 12/2026' },
      { value: '2026-11', label: 'Tháng 11/2026' },
    ]);
  });
});
