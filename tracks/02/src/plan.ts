import { fileURLToPath } from "node:url";
import { at, barsOf, createGrid, sections, type Hit, type Note } from "../../../common/src/score.ts";

export const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));
export const SAMPLES = fileURLToPath(new URL("../samples/", import.meta.url));

export const TRACK = 2;
export const BPM = 174;
export const TAIL_SEC = 5;

export const plan = sections([
  ["cold", 4],
  ["intro", 16],
  ["build1", 16],
  ["drop1a", 16],
  ["drop1b", 16],
  ["break", 24],
  ["build2", 16],
  ["drop2a", 16],
  ["drop2b", 32],
  ["outro", 16],
]);

export const BAR = {
  cold: 0,
  intro: 4,
  build1: 20,
  drop1a: 36,
  drop1b: 52,
  break: 68,
  build2: 92,
  drop2a: 108,
  drop2b: 124,
  half: 140,
  last: 148,
  outro: 156,
  end: 172,
} as const;

export const grid = createGrid(BPM, barsOf(plan), TAIL_SEC);

const DOTTED_SIXTEENTH = 1 / (1.5 * grid.stepSec);

export const THIRTY = DOTTED_SIXTEENTH * 4;
export const pitch = (midi: number): number => THIRTY * 2 ** ((midi - 23) / 12);
export const TUNE_SEMITONES = 12 * Math.log2(pitch(69) / 440);
export const TUNE = 2 ** (TUNE_SEMITONES / 12);

export const everyBar = (from: number, to: number): number[] =>
  Array.from({ length: to - from }, (_, index) => from + index);

export const barSec = (bar: number, step = 0): number => grid.sec(at(bar, step));

export const DROPS = [BAR.drop1a, BAR.drop2a] as const;
export const WAITS = DROPS.map((bar) => bar - 1);
export const HOLES = [BAR.drop1a, BAR.drop1b, BAR.drop2a, BAR.drop2b, BAR.last] as const;
export const HOLE = { from: 1.5, to: 4 } as const;

export type Melt = { tag: string; from: number; hold: number; to: number; midi: number; unit: number };

const melt = (index: number, bar: number, midi: number, whole: boolean): Melt => ({
  tag: "unravel-" + String(index),
  from: at(bar),
  hold: whole ? 6 : 2.5,
  to: whole ? at(bar + 1) : at(bar, 8),
  midi,
  unit: whole ? 1 : 0.5,
});

export const MELTS: readonly Melt[] = [
  melt(1, 43, 35, false),
  melt(2, 59, 30, false),
  melt(3, 115, 35, false),
  melt(4, 131, 30, false),
  melt(5, 140, 31, true),
  melt(6, 142, 33, true),
  melt(7, 144, 35, true),
];

export const LOOSENED = [
  { toBar: 44, unit: 0.5, midi: 35 },
  { toBar: 60, unit: 0.5, midi: 30 },
  { toBar: 68, unit: 1, midi: 30 },
  { toBar: 116, unit: 0.5, midi: 35 },
  { toBar: 132, unit: 0.5, midi: 30 },
  { toBar: 142, unit: 1, midi: 31 },
  { toBar: 144, unit: 1, midi: 33 },
  { toBar: 146, unit: 1, midi: 35 },
  { toBar: 168, unit: 2, midi: 35 },
] as const;

const UNRAVELLED = [43, 59, 67, 115, 131] as const;
export const isUnravelled = (bar: number): boolean => (UNRAVELLED as readonly number[]).includes(bar);

export const holed = <T extends Hit | Note>(events: readonly T[]): T[] =>
  HOLES.reduce<T[]>((left, bar) => {
    const from = at(bar, HOLE.from);
    const to = at(bar, HOLE.to);
    return left.flatMap((event) => {
      const end = "len" in event ? event.step + event.len : event.step;
      if (event.step >= to || (event.step < from && end <= from)) return [event];
      const before = event.step < from ? [{ ...event, len: from - event.step }] : [];
      const after = end >= to + 1.5 ? [{ ...event, step: to, len: end - to, glide: false }] : [];
      return [...before, ...after];
    });
  }, [...events]);
