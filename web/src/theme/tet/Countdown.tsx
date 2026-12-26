import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { CompanyKey } from '@shared/catalog';
import daoHoa from './art/dao-hoa.avif';
import maiHoa from './art/mai-hoa.avif';
import { onTick } from './HeaderScene.ticker';
import type { SeasonInfo } from './season';
import styles from './Countdown.module.css';

const FLOWER: Record<CompanyKey, string> = { bonario: maiHoa, ordinaire: daoHoa };

/** Vị trí và bề rộng từng chữ trong hai tấm ảnh vàng, tính bằng em. Số do xuatkim.py in ra. */
const GLYPHS: Record<string, readonly [x: number, width: number]> = {
  '0': [0, 0.5917],
  '1': [0.8125, 0.3052],
  '2': [1.3385, 0.5448],
  '3': [2.1042, 0.5604],
  '4': [2.8854, 0.6021],
  '5': [3.7083, 0.5604],
  '6': [4.4896, 0.5865],
  '7': [5.2969, 0.4927],
  '8': [6.0104, 0.6021],
  '9': [6.8333, 0.5969],
  Mùng: [0, 2.5266],
  'Chúc mừng': [2.7578, 5.1437],
  'năm mới': [8.1328, 3.9016],
};

/** Hạt lấp lánh quanh số: [trái %, trên %, cỡ px, chu kỳ giây]. Năm hạt sau chỉ hiện khi Tết đã gần. */
const SPARKS = [
  [3, 14, 11, 4.3],
  [96, 4, 15, 5.7],
  [58, 92, 9, 5.1],
  [101, 60, 10, 6.4],
  [36, -2, 8, 4.9],
  [-6, 58, 12, 3.9],
  [74, -8, 11, 4.6],
  [20, 98, 10, 3.6],
  [88, 88, 13, 4.1],
  [48, 40, 8, 3.3],
] as const;
const NEAR_DAYS = 10;
const SHEEN_EVERY = 7;
const SHEEN_SECONDS = 1.1;
const ROLL_MS = 1200;
const ROLL_STEPS = 45;

// Số chỉ chạy một lần cho mỗi lần mở trang, kể cả khi đổi màn làm header dựng lại.
let rolled = false;

/** Số cách đích `steps` nấc, luôn cùng số chữ số với đích để hàng chữ bên cạnh không xê dịch. */
function rollValue(target: number, steps: number): number {
  const low = 10 ** (String(target).length - 1);
  return low + ((target - low + steps) % (9 * low));
}

function useRoll(target: number | null): number | null {
  const [steps, setSteps] = useState(() =>
    rolled || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ROLL_STEPS
  );
  const settled = steps === 0;

  useEffect(() => {
    if (target === null) return;
    if (settled) {
      rolled = true;
      return;
    }
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    const roll = (now: number) => {
      // Lúc mới mở, trang còn bận dựng bảng: khung hình rớt thì số chạy chậm lại chứ không nhảy cóc.
      elapsed += last ? Math.min(now - last, 34) : 0;
      last = now;
      const progress = Math.min(elapsed / ROLL_MS, 1);
      setSteps(Math.round(ROLL_STEPS * (1 - progress) ** 3));
      if (progress < 1) frame = requestAnimationFrame(roll);
    };
    frame = requestAnimationFrame(roll);
    return () => cancelAnimationFrame(frame);
  }, [target, settled]);

  return target === null ? null : rollValue(target, steps);
}

function Gold({ text }: { text: string }) {
  const isWord = !/^\d+$/.test(text);
  let offset = 0;
  return (
    <span className={isWord ? `${styles.gold} ${styles.word}` : styles.gold}>
      {(isWord ? [text] : [...text]).map((glyph, index) => {
        const [x, width] = GLYPHS[glyph] ?? [0, 0];
        const style = { '--x': `${x}em`, '--w': `${width}em`, '--at': `${offset}em` } as CSSProperties;
        offset += width;
        return (
          <i key={index} style={style}>
            <b />
          </i>
        );
      })}
    </span>
  );
}

export interface CountdownProps {
  season: SeasonInfo;
  company: CompanyKey;
  /** Bản gọn cho header thấp của các màn khác. */
  compact?: boolean;
}

/** Đếm ngược Tết bằng chữ lá vàng, đứng thẳng trên nền header. */
export function Countdown({ season, company, compact = false }: CountdownProps) {
  const { kind, big, small, line } = season;
  const ref = useRef<HTMLDivElement>(null);
  const target = kind === 'countdown' ? Number(big) : null;
  const shown = useRoll(target);
  const near = target === null || target <= NEAR_DAYS;

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const sparks = [...root.querySelectorAll<HTMLElement>(`.${styles.spark}`)];
    let fade = 0;
    let sweeping = false;
    return onTick(({ seconds, step, count, calm }) => {
      if (window.scrollY > 200) return;
      fade = Math.min(1, Math.max(0, fade + (calm ? -step : step)));
      const phase = ((seconds + SHEEN_EVERY - 2.2) % SHEEN_EVERY) / SHEEN_SECONDS;
      const sweep = phase <= 1 && (sweeping || !calm);
      if (sweep !== sweeping) {
        // Mặt nạ của vệt sáng tốn máy, nên chỉ dựng trong lúc đang lướt.
        sweeping = sweep;
        root.toggleAttribute('data-sheen', sweep);
      }
      if (sweep) root.style.setProperty('--sheen', phase.toFixed(3));
      if (count % 4) return;
      sparks.forEach((spark, index) => {
        const life = (seconds / (SPARKS[index]?.[3] ?? 5) + index * 0.37) % 1;
        // Loé lên trong nửa đầu chu kỳ rồi nghỉ, nên lúc nào cũng chỉ vài hạt sáng.
        const glow = life < 0.5 ? Math.sin(life * 2 * Math.PI) * fade : 0;
        const next = glow.toFixed(1);
        if (spark.style.opacity !== next) spark.style.opacity = next;
      });
    });
  }, [kind, near]);

  if (kind === 'none') return null;

  const day = kind === 'day' ? big.split(' ') : null;
  // small = "ngày nữa đến Tết Đinh Mùi": bẻ ở chữ "đến" thành hai dòng.
  const [first, second] = small.replace('Đinh Mùi', 'Đinh\u00a0Mùi').split(/ (?=đến )/);

  return (
    <div ref={ref} className={styles.countdown} data-kind={kind} data-near={near} data-compact={compact}>
      <p className="sr-only">{target === null ? line : `Còn ${big} ngày ${small.slice(small.indexOf('đến'))}`}</p>
      <div className={styles.number} aria-hidden="true">
        <img className={styles.flower} src={FLOWER[company]} alt="" loading="lazy" draggable={false} />
        {kind === 'greeting' ? (
          <>
            <Gold text="Chúc mừng" />
            <Gold text="năm mới" />
          </>
        ) : day ? (
          <>
            <Gold text={day[0] ?? ''} />
            <Gold text={day[1] ?? ''} />
          </>
        ) : (
          <Gold text={String(shown)} />
        )}
        {SPARKS.slice(0, near ? SPARKS.length : 5).map(([left, top, size], index) => (
          <span
            key={index}
            className={styles.spark}
            style={{ left: `${left}%`, top: `${top}%`, width: size, height: size }}
          />
        ))}
      </div>
      {small ? (
        <div className={styles.label} aria-hidden="true">
          <strong>{first}</strong>
          {second ? (
            <span>
              đến Tết<em> Đinh{'\u00a0'}Mùi</em>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
