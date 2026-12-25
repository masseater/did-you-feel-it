import { at, knockAt, loosen, sections, type Hit } from "../../../common/src/index.ts";
import { PULSES, type ChordName } from "./theory.ts";

export const TRACK = 1;

export const plan = sections([
  ["reed", 19],
  ["ground", 21],
  ["rise", 16],
  ["lift", 8],
  ["drop1", 32],
  ["open", 32],
  ["void", 5],
  ["breath", 19],
  ["pull", 8],
  ["drop2", 32],
  ["crest", 16],
  ["window", 8],
  ["last", 8],
  ["sink", 32],
]);

export const DROPS = [64, 160] as const;
export const HEADS = [64, 96, 160, 192] as const;
export const FILLS = [40, 56, 96, 128, 192, 224] as const;
export const REVEAL = 151;
export const WINDOW = { from: 208, to: 216 } as const;
export const THIN = [71, 87, 103, 167, 183, 199] as const;

export const waiting = (bar: number): boolean => DROPS.some((drop) => bar === drop - 1);
export const loosening = (bar: number): boolean => FILLS.some((to) => bar >= to - 2 && bar < to);
export const pulsing = (bar: number): boolean => PULSES.some((pulse) => pulse > 0 && (bar === pulse || bar === pulse + 1));

const FILL_LEVEL: Record<number, number> = { 40: 0.62, 56: 0.8, 96: 1, 128: 0.9, 192: 1, 224: 0.95 };

export const fills: Hit[] = FILLS.flatMap((bar) => loosen(bar, { unit: 2, vel: FILL_LEVEL[bar] ?? 1, softer: 0.88 }));
export const keys: Hit[] = DROPS.map((bar) => knockAt(TRACK, bar));

export const inWindow = (step: number): boolean => step > at(WINDOW.from, 1) && step < at(WINDOW.to);
export const thinned = (step: number): boolean => THIN.some((bar) => step >= at(bar, 8) && step < at(bar + 1));

export const outsideHoles = <T extends { step: number }>(events: readonly T[]): T[] =>
  events.filter((event) => !HEADS.some((bar) => event.step > at(bar, 1) && event.step < at(bar, 4)));

const HOME = "D D Eb Eb C C Eb Eb";
const WARM = "D D Eb Eb F F Eb Eb";
const LIFTED = "G G C C D D Eb Eb";
const SHINING = "Bb Bb C C D D Eb Eb";

const HARMONY = new Map<number, ChordName>(
  (
    [
      [19, "Eb Eb Eb D D"],
      [24, HOME],
      [32, HOME],
      [40, HOME],
      [48, LIFTED],
      [56, "D Eb Eb Eb Eb Eb Eb"],
      [64, "D D D D D D D D"],
      [72, "D D D D Eb Eb D D"],
      [80, HOME],
      [88, "D D Eb Eb C C G Eb"],
      [96, LIFTED],
      [104, LIFTED],
      [112, HOME],
      [120, "D D D D D D D D"],
      [133, "Eb Eb Eb D D D D G G G G C C C C D D D D"],
      [152, "Eb Eb Eb Eb Eb Eb Eb"],
      [160, WARM],
      [168, "D D Eb Eb F F Eb D"],
      [176, WARM],
      [184, WARM],
      [192, SHINING],
      [200, SHINING],
      [208, "Bb Eb Eb C D D Eb Eb"],
      [216, SHINING],
      [224, "D D D D Eb Eb D D"],
      [232, "D D D D Eb Eb D D"],
      [240, "D D D D D D D"],
      [247, "Eb Eb Eb D D D D D D"],
    ] as const
  ).flatMap(([from, names]) => names.split(" ").map((name, index) => [from + index, name as ChordName] as const)),
);

export const chordAt = (bar: number): ChordName | undefined => HARMONY.get(bar);

export type Bed = { bar: number; bars: number; chord: ChordName };

export const beds = (from: number, to: number): Bed[] => {
  const out: Bed[] = [];
  for (let bar = from; bar < to; bar += 1) {
    const chord = chordAt(bar);
    if (chord === undefined) continue;
    const last = out.at(-1);
    if (last !== undefined && last.chord === chord && last.bar + last.bars === bar && last.bars < 4) last.bars += 1;
    else out.push({ bar, bars: 1, chord });
  }
  return out;
};
