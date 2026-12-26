import { describe, expect, it } from 'vitest';
import { highlightParts, splitItemName, unitLabel } from './item-text';
import { tokenizeQuery } from './select';

const hits = (parts: { text: string; hit: boolean }[]) =>
  parts.filter((part) => part.hit).map((part) => part.text);
const join = (parts: { text: string }[]) => parts.map((part) => part.text).join('');

describe('splitItemName (tên ba mức)', () => {
  it.each([
    ['ORD-DINING CHAIR-MẪU THỬ (VẢI 01)', 'ORD-DINING CHAIR-', 'MẪU THỬ', ' (VẢI 01)'],
    ['[X1] F-QQ-ABCDE 1234567', '[X1] F-QQ-', 'ABCDE', ' 1234567'],
    ['ORD - MẪU THỬ', 'ORD - ', 'MẪU THỬ', ''],
    ['ORD-GỐI SOFA-THỬ-300', 'ORD-GỐI SOFA-', 'THỬ-300', ''],
    ['F-QQZZ-4321 (01)', 'F-QQZZ-', '4321', ' (01)'],
    ['Bàn thử không mã', '', 'Bàn thử không mã', ''],
    ['', '', '', ''],
  ])('%s', (name, prefix, model, spec) => {
    expect(splitItemName(name)).toEqual({ prefix, model, spec });
  });

  it.each([
    ['chỉ có một đoạn', 'QQZZ', ''],
    ['đoạn ngắn đứng ngay sau danh từ loại hàng', 'ORD-CHAIR-MOI-XANH', 'ORD-CHAIR-'],
    ['đoạn ngắn mà phía sau chỉ còn số ngắn', 'F-QQZZ-300', 'F-'],
    ['đoạn dài hơn 4 chữ', 'F-QQZZXX-THỬ', 'F-'],
    ['đoạn viết thường', 'VB-Qqzz-THỬ', 'VB-'],
    ['gạch ngang có khoảng trắng hai bên', 'QQ - Bàn thử', ''],
  ])('không làm chìm tên mẫu: %s', (_case, name, prefix) => {
    expect(splitItemName(name).prefix).toBe(prefix);
  });

  it('vẫn nhận mã loại có dấu khi tên ở dạng NFD, ghép lại đúng nguyên văn', () => {
    const name = 'ORD-GỐI SOFA-THỬ'.normalize('NFD');
    const { prefix, model, spec } = splitItemName(name);
    expect(model).toBe('THỬ'.normalize('NFD'));
    expect(prefix + model + spec).toBe(name);
  });
});

describe('highlightParts (tô từ khớp)', () => {
  it('tô mọi từ khớp, không phân biệt dấu và hoa thường', () => {
    const parts = highlightParts('Đôn gỗ, đôn vải', tokenizeQuery('don go'));
    expect(hits(parts)).toEqual(['Đôn', 'gỗ', 'đôn']);
    expect(join(parts)).toBe('Đôn gỗ, đôn vải');
  });

  it('giữ đúng vị trí với chuỗi NFD', () => {
    const text = 'Ghế gỗ'.normalize('NFD');
    const parts = highlightParts(text, ['go']);
    expect(hits(parts)).toEqual(['gỗ'.normalize('NFD')]);
    expect(join(parts)).toBe(text);
  });

  it('gộp các từ khớp chồng nhau hoặc kề nhau', () => {
    expect(hits(highlightParts('aaaa', ['aa']))).toEqual(['aaaa']);
    expect(hits(highlightParts('abcdef', ['abc', 'bcd', 'ef']))).toEqual(['abcdef']);
  });

  it('tính trên cả tên rồi cắt đúng đoạn khi từ khớp nằm vắt qua hai mức', () => {
    const full = 'ORD-CHAIR-THỬ';
    const tokens = ['chair-thu'];
    expect(highlightParts('ORD-', tokens, 0, full)).toEqual([{ text: 'ORD-', hit: false }]);
    expect(highlightParts('CHAIR-', tokens, 4, full)).toEqual([{ text: 'CHAIR-', hit: true }]);
    expect(highlightParts('THỬ', tokens, 10, full)).toEqual([{ text: 'THỬ', hit: true }]);
  });

  it('không có từ tìm thì trả nguyên đoạn, chuỗi rỗng thì không có đoạn nào', () => {
    expect(highlightParts('Kệ', [])).toEqual([{ text: 'Kệ', hit: false }]);
    expect(highlightParts('', ['a'])).toEqual([]);
  });
});

describe('unitLabel (đơn vị)', () => {
  it.each([
    ['Units', 'Chiếc'],
    ['Piece', 'Chiếc'],
    ['Set', 'Bộ'],
    ['Roll', 'Cuộn'],
    ['cuộn', 'Cuộn'],
    ['m', 'Mét'],
    ['m2', 'm²'],
    ['Cái', 'Cái'],
  ])('%s -> %s', (unit, label) => {
    expect(unitLabel(unit)).toBe(label);
  });
});
