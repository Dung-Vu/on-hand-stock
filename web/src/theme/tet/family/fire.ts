import { wave } from './acts';
import { createMesh, turn, type Matrix, type Point } from './puppet';
import { SHEET, piece } from './actor';
import type { Stage } from './stage';

/** Lưỡi lửa: [lệch ngang, cao, rộng, chu kỳ, ảnh]. Thấp to phía trước, cao gầy phía sau. */
const TONGUES = [
  [-4, 158, 76, 1.27, 1],
  [-40, 108, 58, 1.09, 0],
  [37, 116, 60, 0.94, 2],
  [-17, 82, 56, 0.79, 2],
  [19, 86, 58, 0.71, 1],
] as const;
const ROWS = 8;
const SPARKS = 7;
const PUFFS = 9;
const fract = (value: number) => value - Math.floor(value);

export interface Hearth {
  flames(stage: Stage, time: number, heat: number): void;
  sparks(stage: Stage, time: number, burst: number): void;
  steam(stage: Stage, time: number, amount: number): void;
}

export function createHearth(mouth: Point, lid: Point): Hearth {
  const tongues = TONGUES.map(([dx, height, width, , art]) =>
    createMesh([mouth[0] + dx - width / 2, mouth[1] - height, width, height], piece(`lua${art}`), SHEET, [], 2, ROWS),
  );
  const rests = tongues.map((mesh) => Float32Array.from(mesh.rest));

  return {
    flames(stage, time, heat) {
      tongues.forEach((mesh, n) => {
        const [dx, height, , period] = TONGUES[n] as (typeof TONGUES)[number];
        const rest = rests[n] as Float32Array;
        const tall = (0.86 + 0.13 * wave(time, period, n * 0.31) + 0.07 * wave(time, period * 0.43, n)) * heat;
        for (let v = 0; v < rest.length; v += 2) {
          const up = (mouth[1] - (rest[v + 1] as number)) / height;
          // Sóng chạy từ gốc lên ngọn, càng lên cao càng lay.
          const sway = Math.sin((time / period) * 6.28 - up * 4.4 + n * 2) * 7 + Math.sin(time * 3.1 - up * 7 + n) * 3;
          mesh.rest[v] = (rest[v] as number) + sway * up * up - dx * 0.25 * up * up;
          mesh.rest[v + 1] = mouth[1] - up * height * tall;
        }
        stage.skin(mesh, [], 0.95, 0.35);
      });
    },
    sparks(stage, time, burst) {
      for (let n = 0; n < SPARKS; n += 1) {
        // Bình thường chỉ một hai tàn; củi vừa đẩy vào thì bung cả đám.
        const share = n < 2 ? 1 : burst;
        if (share < 0.03) continue;
        const period = 1.5 + fract(n * 0.618) * 1.3;
        const life = fract(time / period + n * 0.37);
        const turnNo = Math.floor(time / period + n * 0.37);
        const side = fract(Math.sin(turnNo * 12.9 + n * 78.2) * 43758.5) - 0.5;
        const x = mouth[0] + side * 110 + Math.sin(life * 7 + n) * 7 + side * life * 60;
        const y = mouth[1] - 20 - life * (150 + 90 * fract(n * 0.41));
        const size = 17 * (1 - life * 0.5);
        stage.sprite(piece('cham'), turn([0, 0], 0, [x, y]), [size, size], Math.sin(life * Math.PI) ** 0.6 * share, 0.7);
      }
    },
    steam(stage, time, amount) {
      for (let n = 0; n < PUFFS; n += 1) {
        const life = fract(time / 6.4 + n / PUFFS);
        const side = fract(n * 0.618) - 0.5;
        const size = 62 + life * 128;
        const x = lid[0] + side * 130 * (1 - life * 0.5) + Math.sin(life * 4.2 + n * 1.7) * 15 * life + life * 24;
        const at: Matrix = turn([0, 0], n * 2 + life * (n % 2 ? 1.1 : -1.1), [x, lid[1] + 6 - life * 172]);
        stage.sprite(piece(`khoi${n % 2}`), at, [size, size], Math.min(1, life * 6) * (1 - life) ** 1.1 * amount, 0);
      }
    },
  };
}
