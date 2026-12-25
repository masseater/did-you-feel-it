import { at, hush, waitOf, type Grid, type Hit, type Note } from "../../../common/src/index.ts";
import { DROPS, EIGHTH, TRACK } from "./plan.ts";

export type Hole = { bar: number; until: number };

const STRUCK = 1.5;
export const HOLES: readonly Hole[] = [
  { bar: DROPS[0], until: 4 },
  { bar: DROPS[0] + 16, until: 4 },
  { bar: DROPS[1], until: 4 },
  { bar: DROPS[1] + 16, until: 12 },
];

export const WAIT = waitOf(TRACK);
export const ARRIVALS = [...DROPS, EIGHTH] as const;

export const holeAt = (step: number): Hole | undefined =>
  HOLES.find((hole) => step >= at(hole.bar, STRUCK) - 0.11 && step < at(hole.bar, hole.until) - 0.01);

const waiting = (step: number): boolean => ARRIVALS.some((bar) => step >= at(bar) - WAIT - 1 && step < at(bar) - 0.01);

export const heard = <T extends Hit>(list: readonly T[]): T[] =>
  list.filter((hit) => holeAt(hit.step) === undefined && !waiting(hit.step));

export const stopped = <T extends Note>(list: readonly T[]): T[] =>
  heard(list).map((note) => {
    const end = note.step + note.len;
    const hole = HOLES.find((item) => note.step < at(item.bar, STRUCK) - 0.11 && end > at(item.bar, STRUCK));
    const arrival = ARRIVALS.find((bar) => note.step < at(bar) - WAIT - 1 && end > at(bar) - WAIT - 1);
    if (hole !== undefined) return { ...note, len: at(hole.bar, STRUCK) - 0.1 - note.step };
    if (arrival !== undefined) return { ...note, len: at(arrival) - WAIT - 1 - note.step };
    return note;
  });

export const sustained = <T extends Note>(list: readonly T[]): T[] =>
  list.flatMap((note): T[] => {
    const end = note.step + note.len;
    const hole = HOLES.find((item) => note.step < at(item.bar, STRUCK) - 0.11 && end > at(item.bar, item.until) + 1);
    const pieces = stopped([note]);
    if (hole === undefined) return pieces;
    const from = at(hole.bar, hole.until);
    return [...pieces, { ...note, step: from, len: end - from }];
  });

export const ALONE = [67, 75, 115, 123, 135, 147, 155] as const;

const EDGE = 0.1;
const aloneAt = (step: number): boolean => ALONE.some((bar) => step >= at(bar) - EDGE && step < at(bar + 1) - EDGE);

export const withdrawn = <T extends Hit | Note>(list: readonly T[]): T[] =>
  list
    .filter((event) => !aloneAt(event.step))
    .map((event) => {
      if (!("len" in event)) return event;
      const bar = ALONE.find((item) => event.step < at(item) && event.step + event.len > at(item) - EDGE);
      return bar === undefined ? event : { ...event, len: at(bar) - EDGE - event.step };
    });

export const alone = (grid: Grid): Float32Array => hush(grid, ALONE, { from: -EDGE, until: 16 });

const both = (first: Float32Array, second: Float32Array): Float32Array => {
  const out = new Float32Array(first.length);
  for (let index = 0; index < out.length; index += 1) out[index] = first[index]! * second[index]!;
  return out;
};

export const holding = (grid: Grid): Float32Array =>
  HOLES.reduce<Float32Array>(
    (level, hole) => both(level, hush(grid, [hole.bar], { from: STRUCK, until: hole.until })),
    new Float32Array(grid.length).fill(1),
  );

export const breathless = (grid: Grid): Float32Array => {
  const level = hush(grid, ARRIVALS.map((bar) => bar - 1), { from: 16 - WAIT - 1, until: 16 });
  return level.fill(0, Math.max(0, Math.min(level.length, grid.sample(at(EIGHTH) - WAIT))));
};

export const silences = (grid: Grid): Float32Array => both(holding(grid), breathless(grid));
