import { at, automate, db, highpass, hush, scale, type Stereo } from "../../../common/src/index.ts";
import { grid } from "./plan.ts";
import { BARED, HOLES, PAUSES } from "./score.ts";

type Point = readonly [bar: number, value: number];
const drawn = (points: readonly Point[]): Float32Array => automate(grid, points.map(([bar, value]) => [at(bar), value] as const));
const times = (first: Float32Array, ...rest: readonly Float32Array[]): Float32Array =>
  first.map((value, index) => rest.reduce((total, other) => total * other[index]!, value));

const JUMP = 0.001;
const silence = times(hush(grid, HOLES), hush(grid, PAUSES.map(([from]) => Math.floor(from / 16)), { from: 12, until: 16 }));

const level = drawn([
  [0, -1],
  [16 - JUMP, -1],
  [16, -3],
  [32, -3.4],
  [40 - JUMP, -5],
  [40, 0],
  [88, 0],
  [104, -1.5],
  [112, -3.2],
  [120 - JUMP, -5],
  [120, 0],
  [152, 0],
  [160 - JUMP, -4],
  [160, 0],
  [200, 0],
]).map(db);

const breadth = drawn([
  [0, 0.9],
  [16, 0.5],
  [32, 0.4],
  [40 - JUMP, 0.12],
  [40, 1],
  [88, 1],
  [104, 0.5],
  [120 - JUMP, 0.12],
  [120, 1],
  [152, 0.9],
  [160 - JUMP, 0.2],
  [160, 1],
  [184, 1],
  [200, 0.8],
]);

const floor = drawn([
  [0, 60],
  [16, 70],
  [32, 90],
  [40 - JUMP, 190],
  [40, 24],
  [104, 24],
  [104 + JUMP, 80],
  [112, 100],
  [120 - JUMP, 220],
  [120, 24],
  [152, 24],
  [160 - JUMP, 190],
  [160, 24],
  [200, 24],
]);

const lift = drawn([
  [0, 0],
  [44 - JUMP, 0],
  [44, 1],
  [64 - JUMP, 1],
  [64, 0],
  [200, 0],
]).map(db);

export const lifted = (audio: Stereo): Stereo => scale(audio, lift);
const aside = automate(grid, [[0, 1], ...BARED.flatMap(([from, to]) => [[from, 1], [from + 0.3, 0.2], [to - 0.3, 0.2], [to, 1]] as const)]);

export const yielding = (audio: Stereo): Stereo => scale(audio, aside);
export const cut = (audio: Stereo): Stereo => scale(audio, silence);

export const narrowed = (audio: Stereo): Stereo => {
  const out = { left: new Float32Array(audio.left.length), right: new Float32Array(audio.left.length) };
  for (let index = 0; index < out.left.length; index += 1) {
    const middle = 0.5 * (audio.left[index]! + audio.right[index]!);
    const side = 0.5 * (audio.left[index]! - audio.right[index]!) * breadth[index]!;
    out.left[index] = middle + side;
    out.right[index] = middle - side;
  }
  return out;
};

export const staged = (audio: Stereo): Stereo => scale(narrowed(audio), times(silence, level));
export const thinned = (audio: Stereo): Stereo => highpass(audio, floor, 24);
