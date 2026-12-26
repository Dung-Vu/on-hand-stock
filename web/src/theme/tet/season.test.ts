import { describe, expect, it } from 'vitest';
import { formatDateVN, formatVietnamDateCompact, formatVietnamTime, getSeasonInfo } from './season';

describe('season (mùa Tết Đinh Mùi theo giờ Việt Nam)', () => {
  it('đếm ngược trước giao thừa', () => {
    const info = getSeasonInfo(new Date('2026-12-26T05:00:00Z'));
    expect(info.mode).toBe('tet');
    expect(info.isTet).toBe(true);
    expect(info.monthLabel).toBe('Tháng 12');
    expect(info.day).toBe(26);
    expect(info.headline).toBe('Còn 42 ngày');
    expect(info.subtitle).toBe('đến Tết Đinh Mùi');
  });

  it('xử lý ranh giới giao thừa theo giờ Việt Nam (UTC+7)', () => {
    // 2027-02-05 23:59:59 VN = 2027-02-05T16:59:59Z -> vẫn còn 1 ngày.
    const beforeMidnight = getSeasonInfo(new Date('2027-02-05T16:59:59Z'));
    expect(beforeMidnight.headline).toBe('Còn 1 ngày');
    expect(beforeMidnight.subtitle).toBe('đến Tết Đinh Mùi');
    expect(beforeMidnight.day).toBe(5);

    // 2027-02-06 00:00:00 VN = 2027-02-05T17:00:00Z -> sang Mùng 1.
    const mung1 = getSeasonInfo(new Date('2027-02-05T17:00:00Z'));
    expect(mung1.isTet).toBe(true);
    expect(mung1.day).toBe(6);
    expect(mung1.headline).toBe('Mùng 1');
    expect(mung1.subtitle).toBe('Tết Đinh Mùi');
  });

  it('hiển thị Mùng 1 tới hết Mùng 10', () => {
    const mung10 = getSeasonInfo(new Date('2027-02-15T10:00:00Z'));
    expect(mung10.isTet).toBe(true);
    expect(mung10.headline).toBe('Mùng 10');
    expect(mung10.subtitle).toBe('Tết Đinh Mùi');
  });

  it('chuyển sang Chúc mừng năm mới từ 16/02 tới hết rằm tháng Giêng 20/02/2027', () => {
    const day16 = getSeasonInfo(new Date('2027-02-16T01:00:00Z'));
    expect(day16.isTet).toBe(true);
    expect(day16.headline).toBe('Chúc mừng năm mới');
    expect(day16.subtitle).toBe('');

    // 2027-02-20 23:59:59 VN = 2027-02-20T16:59:59Z -> vẫn là mùa Tết.
    const endOfRam = getSeasonInfo(new Date('2027-02-20T16:59:59Z'));
    expect(endOfRam.isTet).toBe(true);
    expect(endOfRam.headline).toBe('Chúc mừng năm mới');
  });

  it('tự chuyển về ngày thường từ 00:00 VN ngày 21/02/2027', () => {
    const afterRam = getSeasonInfo(new Date('2027-02-20T17:00:00Z'));
    expect(afterRam.mode).toBe('thuong');
    expect(afterRam.isTet).toBe(false);
    expect(afterRam.day).toBe(21);
  });

  it('hỗ trợ xem thử bằng tham số ?mua=tet|thuong', () => {
    const forceRegular = getSeasonInfo(new Date('2026-12-26T05:00:00Z'), 'thuong');
    expect(forceRegular.isTet).toBe(false);
    expect(forceRegular.mode).toBe('thuong');

    const forceTet = getSeasonInfo(new Date('2027-05-01T05:00:00Z'), 'tet');
    expect(forceTet.isTet).toBe(true);
    expect(forceTet.mode).toBe('tet');
    expect(forceTet.headline).toBe('Chúc mừng năm mới');
  });

  it('định dạng giờ và ngày Việt Nam', () => {
    expect(formatVietnamTime('2026-12-26T07:50:00Z')).toBe('14:50');
    expect(formatVietnamDateCompact(new Date('2026-12-26T18:30:00Z'))).toBe('20261227');
    expect(formatDateVN('2027-01-28')).toBe('28/01/2027');
    expect(formatDateVN(null)).toBe('');
  });
});
