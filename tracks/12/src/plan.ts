import { barsOf, createGrid, sectionOf, sections } from "../../../common/src/index.ts";

export const BPM = 172;

export const PLAN = sections([
  ["ring", 16],
  ["theme", 16],
  ["drop1a", 16],
  ["drop1b", 16],
  ["hollow", 8],
  ["break", 24],
  ["gather", 8],
  ["drop2a", 16],
  ["drop2b", 16],
  ["drop2c", 16],
  ["subtract", 24],
  ["converge", 16],
  ["chord", 8],
  ["earth", 14],
]);

export const BARS = barsOf(PLAN);
export const TAIL_SEC = 6;
export const GRID = createGrid(BPM, BARS, TAIL_SEC);
export const barOf = (name: string): number => sectionOf(PLAN, name).bar;

export const EARTH = { s2: 0.30945, t2: 0.3797, s3: 0.4685 } as const;
export const E1 = 41.20344461410875;
export const LONG_LINE_HZ = 39.385;
export const NEUTRAL = 12 * Math.log2(EARTH.t2 / EARTH.s2);
export const FIFTH = 12 * Math.log2(EARTH.s3 / EARTH.s2);
export const SPEED = E1 / (EARTH.s2 / 1000);
