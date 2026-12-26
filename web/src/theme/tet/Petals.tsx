import { useEffect, useRef } from 'react';
import type { CompanyKey } from '@shared/catalog';
import daoCanh from './art/dao-canh.avif';
import maiCanh from './art/mai-canh.avif';
import { onTick, type Beat } from './HeaderScene.ticker';
import styles from './Petals.module.css';

const SHEET: Record<CompanyKey, string> = { bonario: maiCanh, ordinaire: daoCanh };
const CELL = 96;
const BLURRED = 3;
/** Dưới mép header, cánh nhạt bớt để không tranh với chữ trên nền trang. */
const HEADER_BOTTOM = 200;
const BODY_FADE = 0.68;

/** Đốm sáng ấm trôi chậm quanh cành hoa: [cách mép phải, cách mép trên, bán kính, chu kỳ giây]. */
const MOTES = [
  [640, 128, 5, 13],
  [470, 168, 8, 17],
  [380, 74, 4, 12],
  [240, 150, 6, 15],
  [120, 96, 9, 19],
  [60, 170, 4, 14],
  [800, 96, 6, 16],
] as const;
const MOTE_COLOR: Record<CompanyKey, string> = {
  bonario: '255 206 112',
  ordinaire: '255 222 196',
};

interface Petal {
  sprite: number;
  size: number;
  alpha: number;
  x: number;
  y: number;
  fall: number;
  drift: number;
  swing: number;
  phase: number;
  /** Góc xoay trong mặt phẳng, góc lật quanh trục dọc cánh, và tốc độ của chúng. */
  spin: number;
  spinRate: number;
  flip: number;
  flipRate: number;
}

const between = (low: number, high: number) => low + Math.random() * (high - low);

function createPetal(index: number, width: number, height: number): Petal {
  // Cứ bảy cánh có một cánh sát ống kính: to, mờ, trôi nhanh hơn.
  const near = index % 7 === 3;
  const depth = near ? 1.7 : between(0.55, 1);
  return {
    sprite: near ? BLURRED : index % BLURRED,
    size: near ? between(44, 60) : 12 + depth * 13,
    alpha: near ? 0.42 : 0.5 + depth * 0.45,
    x: Math.random() * width,
    y: Math.random() * height,
    fall: 26 * depth + between(0, 10),
    drift: -between(6, 18) * depth,
    swing: between(12, 30) * depth,
    phase: between(0, 6.28),
    spin: between(0, 6.28),
    spinRate: between(-0.5, 0.5),
    flip: between(0, 6.28),
    flipRate: between(0.7, 1.7),
  };
}

/** Cánh hoa rơi toàn trang, nằm sau thẻ nội dung. Tắt hẳn khi máy đặt giảm chuyển động. */
export function Petals({ company }: { company: CompanyKey }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const sheet = new Image();
    let petals: Petal[] = [];
    let width = 0;
    let height = 0;
    let ratio = 1;
    let stop: (() => void) | undefined;

    const glow = document.createElement('canvas');
    glow.width = glow.height = 32;
    const light = glow.getContext('2d');
    if (light) {
      const fill = light.createRadialGradient(16, 16, 0, 16, 16, 16);
      const color = MOTE_COLOR[company];
      fill.addColorStop(0, `rgb(${color} / 95%)`);
      fill.addColorStop(0.4, `rgb(${color} / 32%)`);
      fill.addColorStop(1, `rgb(${color} / 0%)`);
      light.fillStyle = fill;
      light.fillRect(0, 0, 32, 32);
    }

    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const count = width < 821 ? 9 : Math.min(22, Math.round(width / 80));
      petals = Array.from(
        { length: count },
        (_, index) => petals[index] ?? createPetal(index, width, height),
      );
    };

    const draw = ({ seconds: time, step, calm }: Beat) => {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      // Gió: đổi hướng rất chậm, cả đám cánh cùng nghe theo.
      const wind = Math.sin(time * 0.23) * 10 + Math.sin(time * 0.61) * 5;

      const headerEdge = HEADER_BOTTOM - window.scrollY;

      if (headerEdge > 0) {
        for (const [right, top, radius, period] of width < 821 ? MOTES.slice(5) : MOTES) {
          const life = (time / period + radius * 0.37) % 1;
          const x = width - right - life * 34;
          const y = top + 14 - life * 60 - window.scrollY;
          context.globalAlpha = Math.sin(life * Math.PI) * 0.85;
          context.drawImage(glow, (x - radius) * ratio, (y - radius) * ratio, radius * 2 * ratio, radius * 2 * ratio);
        }
      }

      for (const petal of petals) {
        petal.y += petal.fall * step;
        petal.x += (petal.drift + wind) * step;
        petal.spin += petal.spinRate * step;
        petal.flip += petal.flipRate * step;
        if (petal.y > height + petal.size) {
          if (calm) continue;
          // Vừa có gió lại sau lúc lặng: các cánh vào lệch nhau, không ùa xuống một lượt.
          petal.y = -petal.size - (petal.y > height + petal.size + 40 ? Math.random() * height : 0);
          petal.x = Math.random() * (width + 120);
        }
        if (petal.x < -80) petal.x = width + 60;
        else if (petal.x > width + 80) petal.x = -60;

        const turn = Math.cos(petal.flip);
        const x = petal.x + Math.sin(time * 0.9 + petal.phase) * petal.swing;
        const angle = petal.spin + Math.sin(time * 0.7 + petal.phase) * 0.5;
        const scale = (petal.size / CELL) * ratio;
        // Bề ngang co theo góc lật nhưng không về 0: cánh thật cong nên luôn còn thấy mép.
        const across = scale * (turn < 0 ? Math.min(turn, -0.3) : Math.max(turn, 0.3));
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        context.setTransform(cos * across, sin * across, -sin * scale, cos * scale, x * ratio, petal.y * ratio);
        const below = Math.min(1, Math.max(0, (petal.y - headerEdge) / 80));
        context.globalAlpha =
          petal.alpha * (0.72 + 0.28 * Math.abs(turn)) * (1 - below * (1 - BODY_FADE));
        context.drawImage(sheet, petal.sprite * CELL, 0, CELL, CELL, -CELL / 2, -CELL / 2, CELL, CELL);
      }
    };

    // Máy bật giảm chuyển động giữa chừng thì nhịp dừng; xoá luôn cánh đang treo giữa trang.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const clear = () => {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    };

    resize();
    sheet.onload = () => {
      stop = onTick(draw);
    };
    sheet.src = SHEET[company];
    window.addEventListener('resize', resize);
    reduced.addEventListener('change', clear);
    return () => {
      stop?.();
      sheet.onload = null;
      window.removeEventListener('resize', resize);
      reduced.removeEventListener('change', clear);
    };
  }, [company]);

  return <canvas ref={ref} className={styles.petals} aria-hidden="true" />;
}
