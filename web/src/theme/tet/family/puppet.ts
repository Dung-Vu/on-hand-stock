/** Rối 2D: một ảnh phẳng căng lên lưới, lưới uốn theo xương nên khớp cong mềm, không hở mép. */
export type Point = readonly [x: number, y: number];
/** [a, b, c, d, e, f]: x' = ax + cy + e, y' = bx + dy + f. */
export type Matrix = readonly [number, number, number, number, number, number];

export const STILL: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function apply(m: Matrix, [x, y]: Point): Point {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Xoay (và co giãn) quanh một điểm, rồi dời. */
export function turn(at: Point, angle: number, move: Point = [0, 0], sx = 1, sy = 1): Matrix {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const [a, b, c, d] = [cos * sx, sin * sx, -sin * sy, cos * sy];
  return [a, b, c, d, at[0] - a * at[0] - c * at[1] + move[0], at[1] - b * at[0] - d * at[1] + move[1]];
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** Khớp: điểm nối, hướng đi qua khớp, nửa bề rộng vùng uốn. */
export interface Joint {
  at: Point;
  along: Point;
  soft: number;
}

/** Các khớp nối tiếp: hướng ở mỗi khớp là phân giác của hai đoạn xương. */
export function chain(points: readonly Point[], softs: readonly number[]): Joint[] {
  return softs.map((soft, index) => {
    const at = points[index + 1] as Point;
    const before = points[index] as Point;
    const after = points[index + 2] ?? at;
    const unit = (a: Point, b: Point): Point => {
      const [x, y] = [b[0] - a[0], b[1] - a[1]];
      const length = Math.hypot(x, y) || 1;
      return [x / length, y / length];
    };
    const [p, q] = [unit(before, at), after === at ? unit(before, at) : unit(at, after)];
    return { at, along: unit([0, 0], [p[0] + q[0], p[1] + q[1]]), soft };
  });
}

export interface Mesh {
  /** Vị trí nghỉ trong cảnh, toạ độ trên tấm ảnh, và mức theo từng khớp. */
  rest: Float32Array;
  uv: Float32Array;
  weights: Float32Array;
  joints: number;
  index: number[];
}

export type Rect = readonly [x: number, y: number, width: number, height: number];

export function createMesh(
  place: Rect,
  source: Rect,
  sheet: readonly [number, number],
  joints: readonly Joint[],
  columns: number,
  rows: number,
): Mesh {
  const count = (columns + 1) * (rows + 1);
  const mesh: Mesh = {
    rest: new Float32Array(count * 2),
    uv: new Float32Array(count * 2),
    weights: new Float32Array(count * joints.length),
    joints: joints.length,
    index: [],
  };
  for (let row = 0, v = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1, v += 1) {
      const [s, t] = [column / columns, row / rows];
      const [x, y] = [place[0] + s * place[2], place[1] + t * place[3]];
      mesh.rest.set([x, y], v * 2);
      mesh.uv.set([(source[0] + s * source[2]) / sheet[0], (source[1] + t * source[3]) / sheet[1]], v * 2);
      joints.forEach(({ at, along, soft }, j) => {
        const along1 = (x - at[0]) * along[0] + (y - at[1]) * along[1];
        mesh.weights[v * joints.length + j] = smooth(along1 / (2 * soft) + 0.5);
      });
      if (row < rows && column < columns) {
        const below = v + columns + 1;
        mesh.index.push(v, v + 1, below, v + 1, below + 1, below);
      }
    }
  }
  return mesh;
}

/**
 * Tay hai khúc: tìm góc xoay để cổ tay tới đúng đích mà khuỷu không đổi phía.
 * Trả về [góc cánh tay, góc cẳng tay] so với tư thế nghỉ.
 */
export function reach(shoulder: Point, elbow: Point, wrist: Point, target: Point): [number, number] {
  const angle = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const upper = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]);
  const fore = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
  const far = Math.hypot(target[0] - shoulder[0], target[1] - shoulder[1]);
  const span = Math.min(Math.max(far, Math.abs(upper - fore) + 0.5), upper + fore - 0.5);
  const side = Math.sign(
    (elbow[0] - shoulder[0]) * (wrist[1] - shoulder[1]) - (elbow[1] - shoulder[1]) * (wrist[0] - shoulder[0]),
  );
  const open = Math.acos((upper * upper + span * span - fore * fore) / (2 * upper * span));
  const first = angle(shoulder, target) - side * open;
  const bend: Point = [shoulder[0] + Math.cos(first) * upper, shoulder[1] + Math.sin(first) * upper];
  const second = angle(bend, target);
  const wrap = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
  return [wrap(first - angle(shoulder, elbow)), wrap(second - angle(elbow, wrist))];
}
