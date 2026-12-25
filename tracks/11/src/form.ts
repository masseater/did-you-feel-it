import { at, barsOf, createGrid, sections } from "../../../common/src/index.ts";

export const TRACK = 11;
export const BPM = 170;
export const TAIL_SEC = 4;

export const plan = sections([
  ["intro", 14],
  ["verse1", 21],
  ["pre1", 8],
  ["chorus1", 16],
  ["roll1", 16],
  ["verse2", 16],
  ["pre2", 8],
  ["chorus2", 16],
  ["bridge", 16],
  ["steps", 8],
  ["silence", 1],
  ["chorus3", 16],
  ["chant", 5],
  ["week1", 7],
  ["week2", 7],
  ["lastweek", 7],
]);

export const grid = createGrid(BPM, barsOf(plan), TAIL_SEC);

export const STOP = 35;
export const DROP1 = 43;
export const ROLL1 = 59;
export const VERSE2 = 75;
export const PRE2 = 91;
export const DROP2 = 99;
export const BRIDGE = 115;
export const STEPS = 131;
export const SILENCE = 139;
export const DROP3 = 140;
export const CHANT = 156;
export const WEEK1 = 161;
export const WEEK2 = 168;
export const LAST = 175;
export const ASK_BAR = 179;
export const CLIMB = 180;
export const ARRIVAL = 181;
export const MONDAY = 182;

export const DROPS = [DROP1, DROP2, DROP3, WEEK1] as const;
export const FRIDAYS = [5, 12, 19, 26, 33] as const;
export const HEAVY = [DROP1 + 8, ROLL1, ROLL1 + 14, DROP2 + 8, BRIDGE, DROP3 + 8, CHANT, WEEK1 + 5, WEEK2 + 5] as const;
const ENDINGS: readonly number[] = [ROLL1, BRIDGE, CHANT];
export type Span = readonly [from: number, to: number];
export const UPSTAIRS = [VERSE2 + 8, PRE2] as const;
export const FILL_RESTS: readonly Span[] = [...HEAVY.filter((bar) => !ENDINGS.includes(bar)), ...UPSTAIRS].map((bar) => [at(bar - 1, 1), at(bar)]);
export const LANDING: Span = [at(CHANT - 1, 5), at(CHANT)];
export const STROLL_RESTS: readonly Span[] = [...FRIDAYS, STOP].map((bar) => [at(bar - 1, 1), at(bar)]);
export const HUSHED = [DROP1, DROP1 + 8, DROP2, DROP2 + 8, DROP3, DROP3 + 8, WEEK1, WEEK2] as const;

export const isWeekend = (bar: number): boolean => bar % 7 >= 5;
export const barOf = (step: number): number => Math.floor(step / 16);
export const between = (bar: number, from: number, to: number): boolean => bar >= from && bar < to;
