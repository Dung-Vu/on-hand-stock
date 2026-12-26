import { apply, chain, createMesh, multiply, reach, turn, type Matrix, type Mesh, type Point, type Rect } from './puppet';
import type { Stage } from './stage';
import rigData from './rig.json';

/** [x, y, rộng, cao] trên tấm ảnh, rồi [x, y, rộng, cao] trên tranh gốc. */
type Piece = readonly [number, number, number, number, number, number, number, number];
type Side = 'xa' | 'gan';
interface Person {
  ti: number;
  dat: readonly number[];
  than: readonly (readonly number[])[];
  tay: Partial<Record<Side, readonly (readonly number[])[]>>;
}
const rig = rigData as unknown as Record<string, Person> & {
  manh: Record<string, Piece>;
  kho: readonly [number, number];
};

export const SHEET = rig.kho;

export function piece(name: string): Rect {
  const [x, y, width, height] = rig.manh[name] as Piece;
  return [x, y, width, height];
}

/** Đồ vật vẽ nguyên chỗ: góc trái trên của tranh gốc đặt ở đâu, phóng bao nhiêu. */
export function origin(name: string, left: number, top: number, scale: number): Place {
  const [, , , , x, y, width, height] = rig.manh[name] as Piece;
  return [left + (x + width / 2) * scale, top + (y + height / 2) * scale, width * scale, height * scale];
}
/** Tâm và cỡ trong cảnh. */
export type Place = readonly [x: number, y: number, width: number, height: number];

export interface Pose {
  /** Nghiêng người, cúi đầu (radian); hít vào 0..1; nhắm mắt 0..1. */
  lean?: number;
  nod?: number;
  lift?: number;
  breath?: number;
  shut?: number;
  /** Bàn tay rời chỗ nghỉ [ngang, dọc, xoay]. */
  far?: readonly number[];
  near?: readonly number[];
}

interface Arm {
  mesh: Mesh;
  shoulder: Point;
  elbow: Point;
  wrist: Point;
}

export interface Actor {
  pose(next: Pose): void;
  body(stage: Stage): void;
  arm(stage: Stage, side: 'far' | 'near'): void;
  /** Điểm trên tranh gốc sang cảnh, đi theo bàn tay hoặc theo đầu. */
  follow(bone: 'far' | 'near' | 'torso' | 'head', at: Point): Point;
  place(at: Point): Point;
  bone(name: 'far' | 'near' | 'torso' | 'head'): Matrix;
}

export function createActor(name: string): Actor {
  const person = rig[name] as Person;
  const { ti } = person;
  const [left = 0, top = 0] = person.dat;
  const place = ([x = 0, y = 0]: readonly number[]): Point => [left + x * ti, top + y * ti];
  const rect = (key: string): [Rect, Rect] => {
    const [, , , , x, y, width, height] = rig.manh[key] as Piece;
    return [[...place([x, y]), width * ti, height * ti], piece(key)];
  };

  const [base, hip, neck, crown] = person.than.map(place) as [Point, Point, Point, Point];
  const bodyMesh = createMesh(...rect(name), SHEET, chain([base, hip, neck, crown], [110 * ti, 34 * ti]), 12, 20);
  const lids = Object.keys(rig.manh)
    .filter((key) => key.startsWith(`${name}.mi`))
    .map((key) => createMesh(...rect(key), SHEET, [], 1, 1));

  const arm = (side: Side): Arm | null => {
    const joint = person.tay[side];
    if (!joint) return null;
    const [shoulder, elbow, wrist, tip] = joint.map(place) as [Point, Point, Point, Point];
    const before: Point = [shoulder[0] * 2 - elbow[0], shoulder[1] * 2 - elbow[1]];
    const joints = chain([before, shoulder, elbow, wrist, tip], [46 * ti, 40 * ti, 16 * ti]);
    return { mesh: createMesh(...rect(`${name}.${side}`), SHEET, joints, 14, 14), shoulder, elbow, wrist };
  };
  const arms = { far: arm('xa'), near: arm('gan') };

  let torso = turn(hip, 0);
  let head = torso;
  let shut = 0;
  const bones: Record<'far' | 'near', Matrix[]> = { far: [], near: [] };

  return {
    place,
    pose({ lean = 0, nod = 0, lift = 0, breath = 0, far = [0, 0, 0], near = [0, 0, 0], ...rest }) {
      torso = turn(hip, lean, [0, 0], 1 + breath * 0.006, 1 + breath * 0.014);
      head = multiply(torso, turn(neck, nod, [0, -lift]));
      shut = rest.shut ?? 0;
      for (const [side, [dx = 0, dy = 0, twist = 0]] of [['far', far], ['near', near]] as const) {
        const limb = arms[side];
        if (!limb) continue;
        const { shoulder, elbow, wrist } = limb;
        const [s, e, w] = [shoulder, elbow, wrist].map((at) => apply(torso, at)) as [Point, Point, Point];
        const [first, second] = reach(s, e, w, [wrist[0] + dx, wrist[1] + dy]);
        const upper = multiply(turn(s, first), torso);
        const bend = apply(upper, elbow);
        const fore = multiply(turn(e, second, [bend[0] - e[0], bend[1] - e[1]]), torso);
        const end = apply(fore, wrist);
        const hand = multiply(turn(w, second * 0.35 + twist, [end[0] - w[0], end[1] - w[1]]), torso);
        bones[side] = [torso, upper, fore, hand];
      }
    },
    body(stage) {
      stage.skin(bodyMesh, [turn(base, 0), torso, head]);
      if (shut > 0.02) for (const lid of lids) stage.skin(lid, [head], shut);
    },
    arm(stage, side) {
      const limb = arms[side];
      if (limb) stage.skin(limb.mesh, bones[side]);
    },
    bone(which) {
      return which === 'torso' ? torso : which === 'head' ? head : (bones[which][3] as Matrix);
    },
    follow(which, at) {
      return apply(this.bone(which), place(at));
    },
  };
}
