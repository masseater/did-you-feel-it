import {
  at,
  crush,
  db,
  drive,
  duck,
  echo,
  eq,
  fade,
  mixInto,
  normalize,
  pan,
  random,
  reverb,
  reverse,
  scale,
  SR,
  stereo,
  sum,
  toMono,
  toStereo,
  voiceLine,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { snares } from "./drums.ts";
import { panOf } from "./music.ts";
import { passNamed, type Pass } from "./plan.ts";

const PHRASE = "dry/did-you-notice-any-swinging-of-doors-or-other-free-hanging-objects";
const FROM_SEC = 0.65;
const SWING_SEC = 1.0;

type Slice = { step: number; len: number; sec: number; side: number; backward: boolean; vel: number };

const across = (pass: Pass, amount: number): number => panOf((pass.backward ? 1 - amount : amount) * 7, 0.7);

const laid = (pass: Pass, bar: number, from: number, width: number, starts: readonly number[], vel = 1): Slice[] =>
  starts.map((sec, index) => ({
    step: at(bar, from) + index * width,
    len: width,
    sec,
    side: across(pass, (from + index * width) / 16),
    backward: pass.backward,
    vel: vel * (index % 4 === 0 ? 1 : 0.86),
  }));

const STEP_SEC = 60 / 172 / 4;
const inSteps = (start: number, steps: readonly number[]): number[] => steps.map((step) => start + step * STEP_SEC);

const scatter = random("05/chops");
const dust = (count: number): number[] => Array.from({ length: count }, () => FROM_SEC + scatter.next() * 1.25);

export const slices: Slice[] = [
  ...laid(passNamed("A1"), passNamed("A1").bar + 15, 0, 15.5, [FROM_SEC]),
  ...laid(passNamed("B1"), passNamed("B1").bar + 7, 0, 8, inSteps(FROM_SEC, [8, 0])),
  ...laid(passNamed("A2"), passNamed("A2").bar + 7, 4, 4, inSteps(SWING_SEC, [0, 0, 4])),
  ...laid(passNamed("A2"), passNamed("A2").bar + 15, 0, 4, inSteps(SWING_SEC, [-4, 0, 0, 4])),
  ...laid(passNamed("A3"), passNamed("A3").bar + 7, 8, 1, inSteps(SWING_SEC, [0, 0, 1, 2, 0, 1, 2, 3])),
  ...laid(passNamed("A3"), passNamed("A3").bar + 15, 4, 1, inSteps(SWING_SEC, [0, 1, 0, 1, 0, 0, 1, 2, 0, 1, 2, 3])),
  ...laid(passNamed("B3"), passNamed("B3").bar + 11, 8, 0.5, inSteps(SWING_SEC, [7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5, 0])),
  ...laid(passNamed("A4"), passNamed("A4").bar + 7, 8, 0.25, dust(32)),
  ...laid(passNamed("A4"), passNamed("A4").bar + 15, 4, 0.25, dust(48), 0.9),
];

export const chopHits: Hit[] = slices.map(({ step, vel }) => ({ step, vel, tag: "chop" }));

export const renderChops = (grid: Grid): Stereo => {
  const voice = toMono(normalize(voiceLine(PHRASE)));
  const out = stereo(grid.length);
  for (const { step, len, sec, side, backward, vel } of slices) {
    const start = grid.sample(step);
    if (start > grid.length || start < -3 * SR) continue;
    const from = Math.round(sec * SR);
    const cut = voice.slice(from, from + Math.round(grid.sec(len) * SR));
    const edge = Math.min(0.006, grid.sec(len) / 5);
    const piece = fade(backward ? reverse(cut) : cut, edge, edge);
    mixInto(out, pan(toStereo(piece), side), start, { gain: db((vel - 1) * 24) });
  }
  return out;
};

export const ground = (audio: Stereo, grid: Grid): Stereo => {
  const thin = eq(drive(crush(audio, { bits: 11, rateHz: 19000, mix: 0.7 }), { shape: "tube", gainDb: 9, trimDb: -3 }), [
    { kind: "lowCut", hz: 420, slope: 24 },
    { kind: "bell", hz: 1900, db: 4, q: 0.8 },
    { kind: "highCut", hz: 6200, slope: 12 },
  ]);
  const back = scale(echo(thin, { sec: grid.stepSec * 3, feedback: 0.45, pingPong: true, lowHz: 500, highHz: 3200 }), db(-9));
  const hall = scale(reverb(sum(thin, back), { decaySec: 1.6, size: 0.9, preDelayMs: 15, dampHz: 4800, lowCutHz: 420 }), db(-11));
  return scale(sum(thin, back, hall), duck(grid, snares, { depthDb: 2, attackMs: 2, holdMs: 25, releaseMs: 70 }));
};
