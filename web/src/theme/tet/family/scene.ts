import { blink, ease, path, phase, wave } from './acts';
import { createActor, origin, piece, type Actor, type Place } from './actor';
import { createHearth } from './fire';
import { turn, type Point } from './puppet';
import type { Stage } from './stage';

/** Khung cảnh, đơn vị của rig.json. */
export const SCENE: Point = [1000, 1010];

const FIRE: Point = [151, 470];
const LID: Point = [154, 196];
/** Chiếu kéo dài về phía sau cho bà ngồi trọn trên chiếu. */
const [matX, , matWidth] = origin('chieu', -23, 0, 0.83);
const MAT: Place = [matX, 735, matWidth, 560];
const POT = origin('noi', -102, 83, 0.5);
const COVER = origin('nap', -102, 83, 0.5);

const PUSH = 6.4;
const FOLD = 6.8;
const SCOOP = 7.6;
const TIE = 7.2;
const TOUCH = 8.4;
const GRAINS = 26;

function put(stage: Stage, name: string, [x, y, width, height]: Place, alpha = 1, tilt = 0): void {
  stage.sprite(piece(name), turn([0, 0], tilt, [x, y]), [width, height], alpha);
}

/** Dải cong từ a tới b, giữa dải lệch đi `sag`. */
function curve(a: Point, b: Point, sag: Point, steps = 9): Point[] {
  return Array.from({ length: steps }, (_, i): Point => {
    const t = i / (steps - 1);
    const k = 4 * t * (1 - t);
    return [a[0] + (b[0] - a[0]) * t + sag[0] * k, a[1] + (b[1] - a[1]) * t + sag[1] * k];
  });
}

/** Mốc tay: [pha, tay xa x, y, tay gần x, y, nghiêng người]. */
type Keys = readonly (readonly [number, number, number, number, number, number])[];
const moves = (p: number, keys: Keys, energy: number) =>
  path(p, keys).map((value) => value * energy) as unknown as [number, number, number, number, number];

export function createScene() {
  const [grandpa, grandma, mother, girl, father] = ['ong', 'ba', 'me', 'be', 'bo'].map(createActor) as [
    Actor, Actor, Actor, Actor, Actor,
  ];
  const hearth = createHearth(FIRE, LID);

  /** Củi vào tới nơi lúc pha 0,34: lửa bùng rồi dịu dần. */
  const flare = (time: number, energy: number) => {
    const since = phase(time, PUSH, -0.3);
    return ease(since / 0.07) * (1 - ease((since - 0.1) / 0.5)) * energy;
  };

  const feed = (stage: Stage, time: number, energy: number) => {
    const [push = 0, lean = 0] = path(phase(time, PUSH), [
      [0, 40, -0.03],
      [0.12, 44, -0.035],
      [0.34, -26, 0.07],
      [0.5, -20, 0.06],
      [0.8, 38, -0.02],
    ]).map((value) => value * energy);
    grandpa.pose({
      lean: -lean,
      nod: lean * -0.9 + wave(time, 4.7) * 0.012,
      breath: 0.5 + 0.5 * wave(time, 4.3, 0.3),
      shut: blink(time, 6.7, 0.55),
      far: [push, push * 0.2, 0],
      near: [push, push * 0.2, 0],
    });
    put(stage, 'bong', [430, 668, 420, 80], 0.8);
    grandpa.body(stage);
    const [a, b] = [grandpa.follow('far', [205, 606]), grandpa.follow('near', [385, 655])];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const middle: Point = [a[0] + Math.cos(angle) * 8, a[1] + Math.sin(angle) * 8];
    put(stage, 'cui', [...middle, 252, 40], 1, angle);
    grandpa.arm(stage, 'far');
    grandpa.arm(stage, 'near');
  };

  const fold = (stage: Stage, time: number, energy: number) => {
    const [fx, fy, nx, ny, lean] = moves(phase(time, FOLD, 0.37), [
      [0, -24, 0, 40, -58, -0.03],
      [0.14, -26, 2, 36, -64, -0.036],
      [0.38, -8, 12, -58, 14, 0.05],
      [0.48, -4, 16, -60, 18, 0.056],
      [0.6, -30, 14, -40, 22, 0.05],
      [0.72, 0, 16, -60, 18, 0.056],
      [0.86, -18, 6, -20, -20, 0.01],
    ], energy);
    grandma.pose({
      lean: -lean,
      nod: lean * -1.3 + 0.02 * wave(time, 5.1),
      breath: 0.5 + 0.5 * wave(time, 4.6, 0.7),
      shut: blink(time, 7.3, 0.1),
      far: [fx, fy, fx * -0.004],
      near: [nx, ny, ny * -0.004],
    });
    grandma.body(stage);
    const cake: Point = [588, 472];
    put(stage, 'bong', [cake[0], cake[1] + 36, 170, 40], 0.7);
    put(stage, 'banhtron', [cake[0], cake[1], 128, 100]);
    grandma.arm(stage, 'far');
    const hinge: Point = [cake[0] + 52, cake[1] + 2];
    const held = grandma.follow('near', [352, 634]);
    const [dx, dy] = [held[0] - hinge[0], held[1] - hinge[1]];
    const span = Math.hypot(dx, dy);
    // Lá dài không đổi: hai đầu lại gần thì lưng lá vồng ra ngoài.
    const bow = Math.sqrt(Math.max(0, 138 - span)) * 3.2;
    const tip: Point = [held[0] + (dx / span) * 14, held[1] + (dy / span) * 14];
    stage.ribbon(piece('la'), curve(hinge, tip, [(-dy / span) * bow, (dx / span) * bow], 13), 62);
    grandma.arm(stage, 'near');
  };

  const pour = (stage: Stage, time: number, energy: number) => {
    const p = phase(time, SCOOP, 0.12);
    const [fx, fy, nx, ny, lean] = moves(p, [
      [0, 104, 88, 44, 26, 0.05],
      [0.1, 78, 98, 46, 28, 0.056],
      [0.27, 52, 6, 20, 4, -0.01],
      [0.42, -2, -34, -8, 4, 0.02],
      [0.68, -6, -30, -10, 6, 0.026],
      [0.82, 60, 4, 20, 8, 0],
    ], energy);
    const [tilt = 0] = path(p, [[0, -0.35], [0.12, 0.25], [0.3, 0.42], [0.42, 0.2], [0.5, -0.62], [0.66, -0.72], [0.8, 0.1]]);
    mother.pose({
      lean: -lean,
      nod: lean * -1.2 + wave(time, SCOOP, 0.2) * 0.025 * energy,
      breath: 0.5 + 0.5 * wave(time, 4.1, 0.4),
      shut: blink(time, 6.1, 0.8),
      far: [fx, fy, tilt * energy],
      near: [nx, ny, wave(time, SCOOP / 2) * 0.04 * energy],
    });
    put(stage, 'bong', [580, 945, 400, 80], 0.8);
    mother.body(stage);
    put(stage, 'bong', [348, 905, 210, 60], 0.7);
    put(stage, 'banhmo', [348, 888, 150, 84]);
    put(stage, 'bong', [478, 985, 190, 46], 0.8);
    put(stage, 'ro', [470, 942, 142, 102]);
    mother.arm(stage, 'far');
    // Gạo trong bát: đầy lên lúc xúc, vơi dần lúc đổ.
    const full = ease((p - 0.06) / 0.06) * (1 - ease((p - 0.5) / 0.17)) * energy;
    if (full > 0.05) {
      put(stage, 'com', [...mother.follow('far', [193, 598]), 40 * (0.55 + 0.45 * full), 23 * full], 1, tilt * energy + 0.35);
    }
    // Gạo rơi từ miệng bát trong lúc nghiêng, chạm bánh thì tắt.
    const lip = mother.follow('far', [140, 585]);
    for (let n = 0; n < GRAINS; n += 1) {
      const born = 0.47 + (n / GRAINS) * 0.2;
      const age = ((p - born) * SCOOP) / 0.42;
      if (age < 0 || age > 1) continue;
      const side = ((n * 0.618) % 1) - 0.5;
      const x = lip[0] - 2 + side * 16 - age * 5 + side * age * 18;
      const y = lip[1] + 4 + (880 - lip[1] + side * 14) * age * age;
      put(stage, 'gao', [x, y, 19, 8.5], Math.min(1, (1 - age) * 6) * energy, 1.2 + side * 2 + age * 2);
    }
    mother.arm(stage, 'near');
  };

  const play = (stage: Stage, time: number, energy: number) => {
    const p = phase(time, TOUCH, 0.6);
    const [x = 0, y = 0, lean = 0, nod = 0, twist = 0] = path(p, [
      [0, -24, 6, -0.03, 0.02, -0.1],
      [0.14, 2, 70, 0.1, 0.1, 0.5],
      [0.2, -4, 60, 0.09, 0.1, 0.4],
      [0.27, 4, 72, 0.105, 0.11, 0.5],
      [0.4, -38, 10, -0.05, -0.06, -0.2],
      [0.56, -32, -10, -0.05, -0.13, -0.3],
      [0.78, -30, -6, -0.04, -0.11, -0.2],
    ]).map((value) => value * energy);
    // Rụt tay xong thì ngẩng lên cười, người lắc lư theo.
    const happy = ease((p - 0.4) / 0.08) * (1 - ease((p - 0.8) / 0.12)) * energy;
    girl.pose({
      lean: lean + wave(time, 1.7) * 0.018 * happy,
      nod: nod + wave(time, 1.7, 0.2) * 0.035 * happy,
      breath: 0.5 + 0.5 * wave(time, 3.1),
      shut: blink(time, 4.3, 0.35),
      near: [x, y, twist],
    });
    put(stage, 'bong', [150, 975, 300, 60], 0.8);
    girl.body(stage);
    girl.arm(stage, 'near');
  };

  /** Siết lạt hai nhịp, rồi đưa một tay vòng qua bánh. */
  const tie = (stage: Stage, time: number, energy: number) => {
    const [fx, fy, nx, ny, lean] = moves(phase(time, TIE), [
      [0, 14, 20, -20, 14, 0.05],
      [0.13, -50, -34, 44, -40, -0.045],
      [0.18, -52, -36, 46, -42, -0.05],
      [0.3, 12, 18, -18, 12, 0.046],
      [0.43, -52, -36, 44, -41, -0.049],
      [0.48, -52, -36, 46, -42, -0.05],
      [0.6, 6, 10, -8, 0, 0.02],
      [0.71, 8, 14, -62, -58, 0.05],
      [0.82, 14, 22, -84, 18, 0.07],
      [0.92, 14, 22, -34, 26, 0.06],
    ], energy);
    father.pose({
      lean: -lean,
      nod: lean * -1.1,
      breath: 0.5 + 0.5 * wave(time, 3.9),
      shut: blink(time, 5.7, 0.2),
      far: [fx, fy, fx * 0.004],
      near: [nx, ny, nx * -0.004],
    });
    put(stage, 'bong', [780, 975, 430, 80], 0.9);
    father.body(stage);
    father.arm(stage, 'far');
    const cake: Point = [652, 936];
    put(stage, 'bong', [cake[0], cake[1] + 38, 170, 42], 0.8);
    put(stage, 'banh', [cake[0], cake[1], 128, 100]);
    const knot: Point = [cake[0], cake[1] - 22];
    for (const [side, at] of [['far', [178, 584]], ['near', [358, 634]]] as const) {
      const hand = father.follow(side, at);
      const slack = Math.max(0, 96 - Math.hypot(hand[0] - knot[0], hand[1] - knot[1])) * 0.5;
      const out = side === 'far' ? -1 : 1;
      stage.ribbon(piece('lat'), curve(knot, hand, [0, slack]), 6.4);
      stage.ribbon(piece('lat'), curve([hand[0] - out * 2, hand[1] + 2], [hand[0] + out * 17, hand[1] + 20 + wave(time, 1.9) * 2], [out * 3, -9], 7), 5);
    }
    father.arm(stage, 'near');
  };

  return function frame(stage: Stage, time: number, energy: number): void {
    const burst = flare(time, energy);
    const heat = 1 + 0.05 * wave(time, 1.7) + 0.04 * wave(time, 0.61) + 0.34 * burst;
    put(stage, 'chieu', MAT);
    put(stage, 'bong', [155, 548, 390, 84]);
    const rattle = (wave(time, 0.31) * 0.5 + wave(time, 0.47)) * energy;
    put(stage, 'noi', POT);
    put(stage, 'nap', [COVER[0], COVER[1] - Math.abs(rattle) * 2, COVER[2], COVER[3]], 1, rattle * 0.007);
    hearth.steam(stage, time, 1 + burst * 0.2);
    hearth.flames(stage, time, heat);
    feed(stage, time, energy);
    fold(stage, time, energy);
    pour(stage, time, energy);
    play(stage, time, energy);
    tie(stage, time, energy);
    hearth.sparks(stage, time, burst);
    stage.draw([FIRE[0], FIRE[1], 1 + 2.2 * (heat - 1)]);
  };
}
