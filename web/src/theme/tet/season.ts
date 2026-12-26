export type SeasonMode = 'tet' | 'thuong';

export interface SeasonInfo {
  mode: SeasonMode;
  isTet: boolean;
  kind: 'countdown' | 'day' | 'greeting' | 'none';
  big: string;
  small: string;
  line: string;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Mùng 1 Tết Đinh Mùi: 06/02/2027; hết mùa sau rằm tháng Giêng 20/02/2027 (giờ Việt Nam).
const MUNG_1_UTC = Date.UTC(2027, 1, 6);
const MUNG_10_UTC = Date.UTC(2027, 1, 15);
const RAM_THANG_GIENG_UTC = Date.UTC(2027, 1, 20);

export function getVietnamDateParts(now: Date): {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
} {
  // Việt Nam dùng cố định UTC+7, cộng lệch trực tiếp để không phụ thuộc dữ liệu ICU của môi trường.
  const shifted = new Date(now.getTime() + VN_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

export function formatVietnamTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const { hours, minutes } = getVietnamDateParts(parsed);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatVietnamDateCompact(now: Date = new Date()): string {
  const { year, month, day } = getVietnamDateParts(now);
  return `${year}${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
}

export function formatDateVN(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const dayPart = isoDate.slice(0, 10);
  const parts = dayPart.split('-');
  if (parts.length !== 3) return dayPart;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getSeasonInfo(
  now: Date = new Date(),
  override: SeasonMode | null = null
): SeasonInfo {
  const { year, month, day } = getVietnamDateParts(now);
  const todayUtc = Date.UTC(year, month - 1, day);
  const mode: SeasonMode = override ?? (todayUtc <= RAM_THANG_GIENG_UTC ? 'tet' : 'thuong');

  if (mode === 'thuong') {
    return { mode, isTet: false, kind: 'none', big: '', small: '', line: '' };
  }

  const diffDays = Math.round((MUNG_1_UTC - todayUtc) / DAY_MS);
  if (diffDays > 0) {
    return {
      mode,
      isTet: true,
      kind: 'countdown',
      big: String(diffDays),
      small: 'ngày nữa đến Tết Đinh Mùi',
      line: `Còn ${diffDays} ngày đến Tết`,
    };
  }
  if (todayUtc <= MUNG_10_UTC) {
    const big = `Mùng ${1 - diffDays}`;
    const small = 'Tết Đinh Mùi';
    return { mode, isTet: true, kind: 'day', big, small, line: `${big} ${small}` };
  }
  const greeting = 'Chúc mừng năm mới';
  return { mode, isTet: true, kind: 'greeting', big: greeting, small: '', line: greeting };
}
