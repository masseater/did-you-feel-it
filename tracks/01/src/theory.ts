import { at, createGrid, type Grid } from "../../../common/src/index.ts";

export const PERIOD = 26;
export const BARS_PER_PULSE = 19;
export const BPM = (BARS_PER_PULSE * 4 * 60) / PERIOD;
export const BARS = 256;
export const TAIL = 9;

export const grid: Grid = createGrid(BPM, BARS, TAIL);
export const BAR = grid.barSec;
export const BEAT = BAR / 4;
export const STEP = grid.stepSec;

export const PULSES: readonly number[] = Array.from({ length: 14 }, (_, index) => index * BARS_PER_PULSE);

export const LOW_REED = 4096 / PERIOD - 1 / STEP;
export const HIGH_REED = 4096 / PERIOD;

const CENTS = (1200 * Math.log2((LOW_REED * HIGH_REED) / (440 * 440)) + 3700) / 2;

export const tuned = (midi: number): number => 440 * 2 ** ((midi - 69) / 12 + CENTS / 1200);

export const barSample = (bar: number, step = 0): number => grid.sample(at(bar, step));

export type ChordName = "D" | "Eb" | "C" | "G" | "F" | "Bb";

export type Chord = { bass: number; root: number; fifth: number; ninth: number; third: number };

export const CHORDS: Record<ChordName, Chord> = {
  D: { bass: 26, root: 50, fifth: 57, ninth: 63, third: 65 },
  Eb: { bass: 27, root: 51, fifth: 58, ninth: 65, third: 67 },
  C: { bass: 36, root: 48, fifth: 55, ninth: 62, third: 63 },
  G: { bass: 31, root: 55, fifth: 62, ninth: 69, third: 70 },
  F: { bass: 29, root: 53, fifth: 60, ninth: 67, third: 69 },
  Bb: { bass: 34, root: 58, fifth: 65, ninth: 72, third: 74 },
};
