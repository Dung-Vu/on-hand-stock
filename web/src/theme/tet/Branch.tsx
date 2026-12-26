import type { CSSProperties } from 'react';
import { FlowerGroup, type FlowerKind } from './Flower';

const FLOWERS: ReadonlyArray<readonly [number, number, number, number]> = [
  [520, 54, 1.25, 8],
  [408, 92, 1.05, -14],
  [600, 18, 1, 30],
  [540, 122, 0.95, 18],
  [336, 50, 0.8, -20],
  [470, 84, 0.72, 40],
  [414, 142, 0.78, 4],
  [574, 70, 0.7, -32],
  [474, 2, 0.8, 14],
];

const BUDS: ReadonlyArray<readonly [number, number, number, number]> = [
  [262, 108, 0.8, -84],
  [276, 80, 0.7, -70],
  [372, 62, 0.6, -30],
  [440, 122, 0.6, -120],
  [500, 26, 0.65, -40],
  [556, 100, 0.6, 120],
  [306, 109, 0.55, -150],
];

const LEAVES: ReadonlyArray<readonly [number, number, number, number]> = [
  [452, 92, 0.62, 150],
  [360, 56, 0.6, 20],
  [560, 40, 0.7, -24],
  [586, 48, 0.66, 100],
  [430, 92, 0.55, -10],
  [322, 112, 0.55, 170],
  [532, 112, 0.55, -60],
];

export interface BranchProps {
  kind: FlowerKind;
}

export function Branch({ kind }: BranchProps) {
  // Cành đổ từ góc phải trên xuống trái; thân vẽ bằng đa giác vót nhọn kiểu khắc gỗ.
  return (
    <svg
      className="tet-branch"
      viewBox="240 -10 400 170"
      preserveAspectRatio="xMaxYMin meet"
      aria-hidden="true"
    >
      <g className="tet-wood">
        <path d="M640-12C590 8 556 22 520 50C486 76 452 84 408 88C360 92 318 112 262 108C318 119 364 104 410 99C458 95 496 90 532 62C566 36 604 24 652 10Z" />
        <path d="M524 52C500 34 486 14 470-14L480-14C494 10 508 26 534 42Z" />
        <path d="M412 90C392 72 372 58 336 50C374 54 402 66 426 87Z" />
        <path d="M470 80C462 104 444 126 414 142C448 130 472 108 482 76Z" />
        <path d="M572 28C574 60 564 92 540 124C574 96 588 60 584 22Z" />
        <path d="M336 104C318 92 300 84 276 80C302 81 324 88 348 102Z" />
      </g>

      {LEAVES.map(([x, y, s, r], idx) => (
        <g key={`leaf-${idx}`} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
          <path className="tet-leaf" d="M0 0C-7-8-6-20 0-30C6-20 7-8 0 0Z" />
          <path className="tet-vein" d="M1 0V-26" />
        </g>
      ))}

      {BUDS.map(([x, y, s, r], idx) => (
        <g key={`bud-${idx}`} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
          <g className="tet-bloom" style={{ '--i': idx + 5 } as CSSProperties}>
            <path className="tet-fill" d="M0 0C-7-3-8-12 0-18C8-12 7-3 0 0Z" />
            <path
              className="tet-line"
              transform="translate(1.1 0.9)"
              d="M0 0C-7-3-8-12 0-18C8-12 7-3 0 0Z"
            />
            <path className="tet-sepal" d="M0 3C-6 1-6-5-4-8C-2-5 2-5 4-8C6-5 6 1 0 3Z" />
          </g>
        </g>
      ))}

      {FLOWERS.map(([x, y, s, r], idx) => (
        <FlowerGroup key={`fl-${idx}`} kind={kind} x={x} y={y} scale={s} rotate={r} index={idx} />
      ))}
    </svg>
  );
}
