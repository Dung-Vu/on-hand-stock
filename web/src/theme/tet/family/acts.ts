/** Nhịp chuyển động. Mọi hàm đều khép kín theo chu kỳ nên vòng lặp không có điểm nối. */
const TAU = Math.PI * 2;

export const ease = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * k * (k * (k * 6 - 15) + 10);
};

/** Pha 0..1 trong một chu kỳ. */
export const phase = (time: number, period: number, offset = 0) => {
  const p = (time / period + offset) % 1;
  return p < 0 ? p + 1 : p;
};

export const wave = (time: number, period: number, offset = 0) => Math.sin((time / period + offset) * TAU);

/** Đi qua các mốc [pha, x, y, …] và vòng về mốc đầu; dừng êm ở từng mốc như tay người làm. */
export function path<const K extends readonly (readonly number[])[]>(p: number, keys: K): number[] {
  const last = keys.length - 1;
  let from = keys[last] as readonly number[];
  let to = keys[0] as readonly number[];
  let start = (from[0] as number) - 1;
  let end = to[0] as number;
  for (let i = 0; i <= last; i += 1) {
    const key = keys[i] as readonly number[];
    if (p >= (key[0] as number)) {
      from = key;
      to = (keys[i + 1] ?? keys[0]) as readonly number[];
      start = key[0] as number;
      end = i === last ? (to[0] as number) + 1 : (to[0] as number);
    }
  }
  const k = ease((p - start) / (end - start));
  return from.slice(1).map((value, i) => value + ((to[i + 1] as number) - value) * k);
}

/** Chớp mắt: nhắm nhanh, mở nhanh, lâu lâu một lần. */
export const blink = (time: number, period: number, offset: number) => {
  const seconds = phase(time, period, offset) * period;
  return seconds < 0.26 ? Math.sin((seconds / 0.26) * Math.PI) ** 0.5 : 0;
};
