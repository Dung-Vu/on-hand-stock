import { describe, expect, it } from 'vitest';
import { formatDateVN, formatVietnamDateCompact, formatVietnamTime, getSeasonInfo } from './season';

// Giờ Việt Nam -> thời điểm tuyệt đối.
const vn = (day: string, time: string) => new Date(`${day}T${time}+07:00`);

describe('season (mùa Tết Đinh Mùi theo giờ Việt Nam)', () => {
  it('đếm ngược trước Tết', () => {
    expect(getSeasonInfo(vn('2026-12-26', '12:00:00'))).toEqual({
      mode: 'tet',
      isTet: true,
      kind: 'countdown',
      big: '42',
      small: 'ngày nữa đến Tết Đinh Mùi',
      line: 'Còn 42 ngày đến Tết',
    });
  });

  it.each([
    ['2027-02-05', '00:00:00', 'countdown', '1'],
    ['2027-02-05', '23:59:00', 'countdown', '1'],
    ['2027-02-06', '00:00:00', 'day', 'Mùng 1'],
    ['2027-02-06', '23:59:00', 'day', 'Mùng 1'],
    ['2027-02-15', '00:00:00', 'day', 'Mùng 10'],
    ['2027-02-15', '23:59:00', 'day', 'Mùng 10'],
    ['2027-02-16', '00:00:00', 'greeting', 'Chúc mừng năm mới'],
    ['2027-02-16', '23:59:00', 'greeting', 'Chúc mừng năm mới'],
    ['2027-02-20', '00:00:00', 'greeting', 'Chúc mừng năm mới'],
    ['2027-02-20', '23:59:00', 'greeting', 'Chúc mừng năm mới'],
    ['2027-02-21', '00:00:00', 'none', ''],
    ['2027-02-21', '23:59:00', 'none', ''],
  ])('%s %s -> %s "%s"', (day, time, kind, big) => {
    const info = getSeasonInfo(vn(day, time));
    expect(info.kind).toBe(kind);
    expect(info.big).toBe(big);
    expect(info.isTet).toBe(kind !== 'none');
    expect(info.mode).toBe(kind === 'none' ? 'thuong' : 'tet');
  });

  it('ghép chữ nhỏ và dòng tóm tắt theo từng mốc', () => {
    expect(getSeasonInfo(vn('2027-02-06', '08:00:00'))).toMatchObject({
      small: 'Tết Đinh Mùi',
      line: 'Mùng 1 Tết Đinh Mùi',
    });
    expect(getSeasonInfo(vn('2027-02-16', '08:00:00'))).toMatchObject({
      small: '',
      line: 'Chúc mừng năm mới',
    });
  });

  it('cho ép mùa bằng ?mua=tet|thuong', () => {
    expect(getSeasonInfo(vn('2026-12-26', '12:00:00'), 'thuong')).toEqual({
      mode: 'thuong',
      isTet: false,
      kind: 'none',
      big: '',
      small: '',
      line: '',
    });
    expect(getSeasonInfo(vn('2027-05-01', '12:00:00'), 'tet')).toMatchObject({
      mode: 'tet',
      kind: 'greeting',
    });
  });

  it('định dạng giờ và ngày Việt Nam', () => {
    expect(formatVietnamTime('2026-12-26T07:50:00Z')).toBe('14:50');
    expect(formatVietnamDateCompact(new Date('2026-12-26T18:30:00Z'))).toBe('20261227');
    expect(formatDateVN('2027-01-28')).toBe('28/01/2027');
    expect(formatDateVN(null)).toBe('');
  });
});
