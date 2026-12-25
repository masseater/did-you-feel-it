import { at, automate, hush, lowpass, scale, SR, waitOf, type Grid, type Stereo } from "../../../common/src/index.ts";
import { gapAt } from "./earth.ts";
import { DIFFRACTION, DROP1, DROPS, HOLES, REPLY, RETURN, SHADOW, TRACK } from "./score.ts";

const bars = (points: ReadonlyArray<readonly [bar: number, value: number, bend?: number]>): Array<readonly [number, number, number?]> =>
  points.map(([bar, value, bend]) => [bar * 16, value, bend ?? 0] as const);

export const ride = (grid: Grid, points: ReadonlyArray<readonly [bar: number, gainDb: number, bend?: number]>): Float32Array =>
  automate(grid, bars(points)).map((value) => (value <= -90 ? 0 : 10 ** (value / 20)));

export const sweep = (grid: Grid, points: ReadonlyArray<readonly [bar: number, hertz: number, bend?: number]>): Float32Array =>
  automate(
    grid,
    bars(points.map(([bar, hertz, bend]) => [bar, Math.log2(hertz), bend] as const)),
  ).map((value) => 2 ** value);

type Span = { from: number; to: number; gap: (bar: number) => number; level: (bar: number) => number };

const ramp = (value: number, from: number, to: number): number => Math.max(0, Math.min(1, (value - from) / (to - from)));

const SPANS: readonly Span[] = [
  {
    from: 76,
    to: SHADOW,
    gap: (bar) => (bar >= DIFFRACTION ? 0 : (gapAt(bar).core ?? 0)),
    level: (bar) => 0.75 * ramp(bar, 76, 90) * (1 - ramp(bar, 99, SHADOW)),
  },
  { from: 144.02, to: 151, gap: (bar) => Math.max(0, gapAt(bar).ab ?? 0), level: (bar) => 0.7 * (1 - ramp(bar, 146.5, 151)) },
];

export const reflect = (audio: Stereo, grid: Grid, amount: number): Stereo => {
  const out = scale(audio, 1);
  const stepSamples = grid.sec(1) * SR;
  for (const span of SPANS) {
    const from = grid.sample(span.from * 16);
    const to = Math.min(audio.left.length, grid.sample(span.to * 16));
    for (let index = from; index < to; index += 1) {
      const bar = index / stepSamples / 16;
      const level = amount * span.level(bar);
      if (level <= 0) continue;
      const position = index - span.gap(bar) * stepSamples;
      const whole = Math.floor(position);
      const part = position - whole;
      if (whole < 1) continue;
      const trim = 1 / (1 + 0.6 * level);
      const left = audio.left[whole]! + (audio.left[whole + 1]! - audio.left[whole]!) * part;
      const right = audio.right[whole]! + (audio.right[whole + 1]! - audio.right[whole]!) * part;
      out.left[index] = (audio.left[index]! + level * left) * trim;
      out.right[index] = (audio.right[index]! + level * right) * trim;
    }
  }
  return out;
};

export const graze = (audio: Stereo, grid: Grid, floorHz = 320): Stereo => {
  const from = grid.sample(DIFFRACTION * 16);
  const to = Math.min(audio.left.length, grid.sample(SHADOW * 16));
  const cutoff = sweep(grid, [[DIFFRACTION, 19000], [SHADOW, floorHz, 0.6]]).slice(from, to);
  const cut = { left: audio.left.slice(from, to), right: audio.right.slice(from, to) };
  const dark = lowpass(cut, cutoff, 24);
  const out = scale(audio, 1);
  out.left.set(dark.left, from);
  out.right.set(dark.right, from);
  const fadeOut = Math.round(0.004 * SR);
  for (let index = 0; index < fadeOut; index += 1) {
    const level = 1 - index / fadeOut;
    out.left[to + index]! *= level;
    out.right[to + index]! *= level;
  }
  return out;
};

export const stillness = (grid: Grid): Float32Array => {
  const holes = new Float32Array(grid.length).fill(1);
  for (const { bar, until } of HOLES) {
    const one = hush(grid, [bar], { until });
    for (let index = 0; index < holes.length; index += 1) holes[index]! *= one[index]!;
  }
  const waits = hush(grid, DROPS.map((bar) => bar - 1), { from: 16 - waitOf(TRACK) - 0.7, until: 16 });
  return holes.map((value, index) => value * waits[index]!);
};

export const replying = (grid: Grid): Float32Array => hush(grid, [REPLY.bar], REPLY);

export const distant = (audio: Stereo, grid: Grid): Stereo => {
  const to = grid.sample(at(DROP1));
  const cutoff = sweep(grid, [[0, 420], [17, 420], [24, 1500], [29, 3400], [DROP1, 3400]]).slice(0, to);
  const level = ride(grid, [[0, -3], [24, -4], [29, -4], [DROP1 - 0.01, -4], [DROP1, 0]]);
  const dark = lowpass({ left: audio.left.slice(0, to), right: audio.right.slice(0, to) }, cutoff, 12);
  const out = scale(audio, 1);
  out.left.set(dark.left);
  out.right.set(dark.right);
  return scale(out, level);
};

export const lastStop = (grid: Grid, fromStep: number): Float32Array => hush(grid, [RETURN], { from: fromStep, until: 16 * 8 });
