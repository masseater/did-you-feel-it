import { type Grid } from "../../../common/src/index.ts";
import { FLASHES, QUARTER_TURN } from "./plan.ts";

export type Beam = { main?: number; side?: number; riseSteps?: number; fallSteps?: number; floor?: number; from?: number; to?: number };

export const beam = (grid: Grid, options: Beam = {}): Float32Array => {
  const out = new Float32Array(grid.length).fill(options.floor ?? 0);
  const floor = options.floor ?? 0;
  const rise = options.riseSteps ?? 8;
  const fall = options.fallSteps ?? 12;
  const add = (center: number, height: number): void => {
    if (height <= 0) return;
    const from = Math.max(0, grid.sample(center - rise));
    const middle = grid.sample(center);
    const to = Math.min(out.length, grid.sample(center + fall));
    for (let index = from; index < to; index += 1) {
      const away = index < middle ? (middle - index) / (middle - grid.sample(center - rise)) : (index - middle) / (grid.sample(center + fall) - middle);
      const shape = index < middle ? (1 - away) ** 2.4 : 0.5 + 0.5 * Math.cos(Math.PI * away);
      const value = floor + (height - floor) * shape;
      if (value > out[index]!) out[index] = value;
    }
  };
  for (const flash of FLASHES) {
    if (flash < (options.from ?? 0) || flash >= (options.to ?? Number.POSITIVE_INFINITY)) continue;
    add(flash, options.main ?? 1);
    add(flash - QUARTER_TURN, options.side ?? 0.35);
    add(flash + QUARTER_TURN, options.side ?? 0.35);
  }
  return out;
};

export const pausing = (grid: Grid, spans: ReadonlyArray<readonly [from: number, to: number]>): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  const fade = 432;
  for (const [from, to] of spans) {
    const start = grid.sample(from);
    const end = grid.sample(to);
    for (let index = Math.max(0, start - fade); index < Math.min(out.length, end); index += 1) out[index] = Math.max(0, (start - index) / fade);
  }
  return out;
};

export const passing = (grid: Grid, reachSteps: number): Float32Array => {
  const out = new Float32Array(grid.length);
  for (const flash of FLASHES) {
    const from = Math.max(0, grid.sample(flash - 44));
    const to = Math.min(out.length, grid.sample(flash + 44));
    const middle = grid.sample(flash);
    const reach = grid.sample(reachSteps) - grid.sample(0);
    for (let index = from; index < to; index += 1) out[index] = Math.tanh((index - middle) / reach);
  }
  return out;
};

export const along = (grid: Grid, points: ReadonlyArray<readonly [step: number, value: number]>): Float32Array => {
  const out = new Float32Array(grid.length);
  const first = points[0];
  if (first === undefined) return out;
  out.fill(first[1]);
  points.forEach(([step, value], index) => {
    const from = grid.sample(step);
    const next = points[index + 1];
    const to = next === undefined ? out.length : grid.sample(next[0]);
    const aim = next?.[1] ?? value;
    for (let position = Math.max(0, from); position < Math.min(out.length, to); position += 1) {
      out[position] = value + (aim - value) * ((position - from) / Math.max(1, to - from));
    }
  });
  return out;
};
