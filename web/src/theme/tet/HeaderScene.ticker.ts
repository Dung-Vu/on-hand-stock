/**
 * Một nhịp chung cho mọi hiệu ứng Tết. Trình duyệt chỉ phải vẽ lại 24 lần mỗi giây thay vì 60:
 * cành và cánh hoa đi chậm nên mắt không thấy khác, còn CPU giảm gần một nửa.
 *
 * Trang này mở suốt ngày ở kho, nên khi không ai đụng tới máy thì gió lặng dần rồi nhịp nghỉ hẳn.
 */
export interface Beat {
  /** Đồng hồ riêng, đứng lại lúc nghỉ để chạy tiếp không bị nhảy hình. */
  seconds: number;
  step: number;
  count: number;
  /** Gió đang lặng: cánh rơi khỏi trang thì thôi, không thả cánh mới. */
  calm: boolean;
}
type Tick = (beat: Beat) => void;

const INTERVAL_MS = 1000 / 24;
const CALM_AFTER_MS = 60_000;
const REST_AFTER_MS = 125_000;
const WAKE_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll'] as const;

const ticks = new Set<Tick>();
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const beat: Beat = { seconds: 0, step: 0, count: 0, calm: false };
let timer = 0;
let frame = 0;
let last = 0;
let lastActive = 0;

function stop(): void {
  window.clearInterval(timer);
  cancelAnimationFrame(frame);
  timer = 0;
}

function run(now: number): void {
  const idle = now - lastActive;
  beat.step = Math.min(Math.max(now - last, 0), 80) / 1000;
  beat.seconds += beat.step;
  beat.count += 1;
  beat.calm = idle > CALM_AFTER_MS;
  last = now;
  for (const tick of ticks) tick(beat);
  if (idle > REST_AFTER_MS) stop();
}

function sync(): void {
  stop();
  if (ticks.size === 0 || document.hidden || reduced.matches) return;
  last = performance.now();
  lastActive = last;
  timer = window.setInterval(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(run);
  }, INTERVAL_MS);
}

function wake(): void {
  lastActive = performance.now();
  if (!timer) sync();
}

/** Tự dừng khi tab ẩn hoặc máy đặt giảm chuyển động. Trả về hàm huỷ. */
export function onTick(tick: Tick): () => void {
  if (ticks.size === 0) {
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    for (const name of WAKE_EVENTS) window.addEventListener(name, wake, { passive: true });
  }
  ticks.add(tick);
  sync();
  return () => {
    ticks.delete(tick);
    if (ticks.size > 0) return;
    stop();
    document.removeEventListener('visibilitychange', sync);
    reduced.removeEventListener('change', sync);
    for (const name of WAKE_EVENTS) window.removeEventListener(name, wake);
  };
}
