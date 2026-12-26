import { describe, expect, it } from 'vitest';
import { buildExcelFilename } from './excel';

describe('buildExcelFilename', () => {
  it('tạo đúng mẫu tên file cho Tất cả, kho thường và Kho Vải có dấu', () => {
    const date = new Date('2026-12-26T05:00:00Z');
    expect(buildExcelFilename('bonario', '', date)).toBe('ton-kho-bonario-tat-ca-20261226.xlsx');
    expect(buildExcelFilename('ordinaire', 'ORDST', date)).toBe(
      'ton-kho-ordinaire-ordst-20261226.xlsx'
    );
    expect(buildExcelFilename('bonario', 'Kho Vải', date)).toBe(
      'ton-kho-bonario-kho-vai-20261226.xlsx'
    );
  });

  it('tính ngày theo giờ Việt Nam khi UTC chưa sang ngày mới', () => {
    // 2026-12-26T18:00:00Z = 2026-12-27 01:00 VN.
    const date = new Date('2026-12-26T18:00:00Z');
    expect(buildExcelFilename('bonario', 'ACENB', date)).toBe(
      'ton-kho-bonario-acenb-20261227.xlsx'
    );
  });
});
