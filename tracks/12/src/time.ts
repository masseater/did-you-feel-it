import { at, db, mixInto, onePole, seconds, SR, stereo, type Grid, type Stereo } from "../../../common/src/index.ts";
import { readerOf, type Shade } from "./ring.ts";

export type Span = readonly [fromBar: number, toBar: number];

export const windowOf = (grid: Grid, [fromBar, toBar]: Span, tailSec = 0): Grid & { offset: number } => {
  const offset = Math.max(0, grid.sample(at(fromBar)));
  const length = Math.max(0, Math.min(grid.length, grid.sample(at(toBar)) + seconds(tailSec)) - offset);
  return {
    ...grid,
    offset,
    length,
    sample: (step) => grid.sample(step) - offset,
    sec: (step) => grid.sec(step),
    stepOf: (sec) => grid.stepOf(sec + offset / SR),
  };
};

export const audible = <T extends { step: number; len: number }>(grid: Grid, notes: readonly T[], tailSec = 1): T[] =>
  notes.filter((note) => grid.sample(note.step) < grid.length && grid.sample(note.step + note.len) + seconds(tailSec) > 0);

export const inside = <T extends { step: number }>(events: readonly T[], [fromBar, toBar]: Span): T[] =>
  events.filter((event) => event.step >= at(fromBar) && event.step < at(toBar));

export const windows = (grid: Grid, spans: readonly Span[], tailSec: number, render: (local: Grid & { offset: number }, span: Span) => Stereo | Float32Array): Stereo => {
  const out = stereo(grid.length);
  for (const span of spans) {
    const local = windowOf(grid, span, tailSec);
    if (local.length === 0) continue;
    mixInto(out, render(local, span), local.offset);
  }
  return out;
};

export const shadeOf = (grid: Grid, points: Shade, hertz = 40): Float32Array => {
  const read = readerOf(points);
  const out = new Float32Array(grid.length);
  for (let index = 0; index < out.length; index += 32) out.fill(read(grid.stepOf(index / SR)), index, index + 32);
  const first = out[0] ?? 0;
  return onePole(out.map((value) => value - first), hertz).map((value) => value + first);
};

export const gainOf = (grid: Grid, points: Shade, hertz = 40): Float32Array => shadeOf(grid, points, hertz).map(db);
