import { describe, expect, it } from 'vitest';
import { buildStocktakeFilename } from './excel';

describe('buildStocktakeFilename', () => {
  it('tạo đúng tên file kiem-kho-<kho>-YYYY-MM.xlsx', () => {
    expect(buildStocktakeFilename('ORDST', '2026-12')).toBe('kiem-kho-ordst-2026-12.xlsx');
    expect(buildStocktakeFilename('Kho Vải', '2026-12')).toBe('kiem-kho-kho-vai-2026-12.xlsx');
    expect(buildStocktakeFilename('O-BAP', '2027-01')).toBe('kiem-kho-o-bap-2027-01.xlsx');
  });
});
