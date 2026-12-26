import type { CSSProperties } from 'react';

export type FlowerKind = 'mai' | 'dao';

// Mai: cánh tròn, mép hơi gợn; đào: cánh thuôn, đầu có khía.
const PETAL_PATH: Record<FlowerKind, string> = {
  mai: 'M0-3C-7-6-12-13-10-20C-9-25-4-27 0-25.5C4-27 9-25 10-20C12-13 7-6 0-3Z',
  dao: 'M0-3C-6-7-10.5-14-8.5-21C-7-25.5-3-27-.6-28L0-25L.6-28C3-27 7-25.5 8.5-21C10.5-14 6-7 0-3Z',
};

const ANGLES = [0, 72, 144, 216, 288] as const;
const STAMEN_OFFSETS = [-14, 8] as const;

export interface FlowerGroupProps {
  kind: FlowerKind;
  x: number;
  y: number;
  scale?: number;
  rotate?: number;
  index?: number;
  animate?: boolean;
}

export function FlowerGroup({
  kind,
  x,
  y,
  scale = 1,
  rotate = 0,
  index = 0,
  animate = true,
}: FlowerGroupProps) {
  const petal = PETAL_PATH[kind];
  const bloomStyle = animate ? ({ '--i': index } as CSSProperties) : undefined;

  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      <g className={animate ? 'tet-bloom' : undefined} style={bloomStyle}>
        <g className="tet-fill">
          {ANGLES.map((angle) => (
            <path key={angle} d={petal} transform={`rotate(${angle})`} />
          ))}
        </g>
        <g className="tet-line" transform="translate(1.3 1.1)">
          {ANGLES.map((angle) => (
            <path key={angle} d={petal} transform={`rotate(${angle})`} />
          ))}
        </g>
        <circle className="tet-eye" r="4.2" />
        <g className="tet-stamen">
          {ANGLES.flatMap((angle) =>
            STAMEN_OFFSETS.map((delta) => (
              <path
                key={`${angle}-${delta}`}
                d={`M0-3V-${delta < 0 ? 11 : 9}`}
                transform={`rotate(${angle + 36 + delta})`}
              />
            ))
          )}
        </g>
        <g className="tet-dot">
          {ANGLES.flatMap((angle) =>
            STAMEN_OFFSETS.map((delta) => (
              <circle
                key={`${angle}-${delta}`}
                cy={delta < 0 ? -12 : -10}
                r="1.5"
                transform={`rotate(${angle + 36 + delta})`}
              />
            ))
          )}
        </g>
      </g>
    </g>
  );
}

export interface FlowerIconProps {
  kind: FlowerKind;
  large?: boolean;
  className?: string;
}

export function FlowerIcon({ kind, large = false, className }: FlowerIconProps) {
  const classes = ['tet-fl', large ? 'tet-fl-large' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <svg className={classes} data-kind={kind} viewBox="-30 -30 60 60" aria-hidden="true">
      <FlowerGroup kind={kind} x={0} y={1} scale={1} rotate={0} animate={false} />
    </svg>
  );
}
