import { midi } from "../../../common/src/index.ts";
import {
  BRIDGE,
  CHANT,
  CLIMB,
  DROP1,
  DROP2,
  DROP3,
  LAST,
  PRE2,
  ROLL1,
  SILENCE,
  STEPS,
  STOP,
  VERSE2,
} from "./form.ts";

export type Chord = { bar: number; name: string; low: readonly number[]; mid: readonly number[]; third?: Third; sub: string };
export type Third = { step: number; from: number; to: number };
type Shape = Omit<Chord, "bar">;

const tones = (text: string): number[] => (text === "" ? [] : text.split(" ").map(midi));

const chord = (name: string, low: string, mid: string, sub: string, third = ""): Shape => {
  const [step = "", from = "", to = ""] = third.split(" ");
  return {
    name,
    low: tones(low),
    mid: tones(mid),
    sub,
    ...(third === "" ? {} : { third: { step: Number(step), from: midi(from), to: midi(to) } }),
  };
};

const WEEK: readonly Shape[] = [
  chord("Eb9", "Eb2 Bb2", "F3 Bb3 F4", "Eb1 - - - . . Eb1 - Bb1 - Eb2 - Bb1 - . ."),
  chord("Db9", "Db2 Ab2", "Eb3 Ab3 Eb4", "Db2 - - - . . Db2 - Ab1 - Db2 - Ab1 - . ."),
  chord("Ab9/C", "C2 Ab2", "Eb3 Ab3 Eb4", "C2 - - - . . C2 - Ab1 - C2 - Eb2 - . ."),
  chord("Fm7", "F2 C3", "Eb3 Ab3 Eb4", "F1 - - - . . F1 - C2 - F1 - Ab1 - . ."),
  chord("Bbsus4", "Bb1 F2", "Bb2 F3 Bb3", "Bb1 - - - . . Bb1 - F1 - Bb1 - D2 - . .", "12 Eb4 D4"),
  chord("Ab9", "Ab1 Eb2", "Bb2 Eb3 Bb3", "Ab1? - - - - - - - - - - - . . . .", "14 Bb3 C4"),
  chord("Ab9/Bb", "Bb1 Ab2", "Eb3 Bb3 Eb4", "Bb1? - - - - - - - - - - - . . . ."),
];

const PRE: readonly Shape[] = [
  chord("月曜なし", "", "", ""),
  chord("Bb9/D", "D2 D3", "F3 Bb3 F4", ""),
  chord("Db9", "Db2 Db3", "Ab3 Eb4", ""),
  chord("Ab9/C", "C2 C3", "Ab3 Eb4", ""),
  chord("Abm9/Cb", "Cb2 Cb3", "Ab3 Eb4", ""),
  chord("Eb9/Bb", "Bb1 Bb2", "Eb3 F3 Bb3", ""),
  chord("Ab9/Bb", "Bb1 Bb2", "Eb3 Ab3 Eb4", ""),
  chord("無音", "", "", ""),
];

const CHORUS: readonly Shape[] = [
  chord("Ab9", "Ab1 Ab2", "Eb3 Bb3 Eb4", "Ab1 - - - - . Ab1 - . . Ab1 - - - - ."),
  chord("Ab9", "Ab1 Ab2", "Eb3 Bb3 Eb4", "Ab1 - - - - . Ab1 - . . Eb2 - - C2 - .", "12 Bb3 C4"),
  chord("Eb", "Eb2 Bb2", "Eb3 Bb3 Eb4", "Eb1 - - - - . Eb1 - . . Bb1 - - - - ."),
  chord("Fm7", "F2 C3", "Ab3 C4 Eb4", "F1 - - - - . F1 - . . Ab1 - - Bb1 - ."),
  chord("Cm7", "C2 G2", "Eb3 Bb3 Eb4", "C2 - - - - . C2 - . . G1 - - - - ."),
  chord("Cm7/Bb", "Bb1 G2", "Eb3 C4 Eb4", "Bb1 - - - - . Bb1 - . . Bb1 - - - - ."),
  chord("Abmaj7", "Ab1 Ab2", "Eb3 C4 Eb4", "Ab1 - - - - . Ab1 - . . Ab1 - - - - ."),
  chord("Bbsus4", "Bb1 F2", "Bb2 F3 Bb3", "Bb1 - - - - . Bb1 - . . F1 - - Bb1 - .", "12 Eb4 D4"),
  chord("Ab9", "Ab1 Ab2", "Eb3 Bb3 Eb4", "Ab1 - - - - . Ab1 - . . Ab1 - - - - ."),
  chord("Ab9", "Ab1 Ab2", "Eb3 Bb3 Eb4", "Ab1 - - - - . Ab1 - . . Eb2 - - C2 - .", "12 Bb3 C4"),
  chord("Eb/G", "G1 G2", "Eb3 Bb3 Eb4", "G1 - - - - . G1 - . . Bb1 - - - - ."),
  chord("Cm7", "C2 G2", "Eb3 Bb3 C4", "C2 - - - - . C2 - . . G1 - - - - ."),
  chord("Fm9", "F2 C3", "Ab3 C4 Eb4", "F1 - - - - . F1 - . . C2 - - F1 - ."),
  chord("Gm7", "G1 G2", "D3 Bb3 D4", "G1 - - - - - - - . . . . . . . ."),
  chord("Abm6", "Ab1 Ab2", "Eb3 Cb4 Eb4", "Ab1 - - - - - - - - - - - - - . ."),
  chord("Eb", "Eb2 Bb2", "Eb3 Bb3 Eb4", "Eb1 - - - . . Eb2 - . . Bb1 - - - - .", "8 F3 G3"),
];

const ROLL: readonly Shape[] = [
  chord("Eb/Bb", "Bb1 Bb2", "G3 Bb3 Eb4", "Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . Eb2 - - C2 - ."),
  chord("Abmaj7", "Ab1 Ab2", "G3 C4 Eb4", "Ab1 . Ab1 . Ab1 . Ab1 . Ab1 . Eb2 - - C2 - ."),
  chord("Fm7", "F2 C3", "Ab3 C4 Eb4", "F1 . F1 . F1 . F1 . F1 . C2 - - Ab1 - ."),
  chord("Eb/G", "G1 G2", "Bb3 Eb4", "G1 . G1 . G1 . G1 . G1 . Bb1 - - Eb2 - ."),
];

const OPEN_HOME = chord("Eb9", "Eb2 Bb2", "F3 Bb3 F4", "", "12 F4 G4");

const HOME: readonly Shape[] = [
  chord("Ebmaj9", "Eb2 Bb2", "G3 D4 F4", "Eb1 - - - - - - - - - . . . . . ."),
  chord("Ebmaj9", "Eb2 Bb2", "G3 D4 F4", "Eb1 - - - - - . . . . Bb1 - - - . ."),
  chord("Cm7", "C2 G2", "Eb3 G3 Bb3", "C2 - - - - - - - - - . . . . . ."),
  chord("Cm7", "C2 G2", "Eb3 G3 Bb3", "C2 - - - - - . . . . G1 - - - . ."),
  chord("Abmaj9", "Ab1 Eb2", "C3 G3 Bb3", "Ab1 - - - - - - - - - . . . . . ."),
  chord("Abmaj9", "Ab1 Eb2", "C3 G3 Bb3", "Ab1 - - - - - . . . . Ab1 - - - . ."),
  chord("Bb11", "Bb1 F2", "Ab2 Eb3 Bb3", "Bb1 - - - - - - - - - . . . . . ."),
  chord("Bb11", "Bb1 F2", "Ab2 Eb3 Bb3", "Bb1 - - - - - . . . . Bb1 - - - . ."),
  chord("Gm7", "G1 D2", "F3 Bb3 D4", "G1 - - - - - - - - - . . . . . ."),
  chord("Gm7", "G1 D2", "F3 Bb3 D4", "G1 - - - - - . . . . D2 - - - . ."),
  chord("Cm7", "C2 G2", "Eb3 G3 Bb3", "C2 - - - - - - - - - . . . . . ."),
  chord("Cm7", "C2 G2", "Eb3 G3 Bb3", "C2 - - - - - . . . . G1 - - - . ."),
  chord("Fm9", "F1 C2", "Ab2 Eb3 C4", "F1 - - - - - - - - - . . . . . ."),
  chord("Fm9", "F1 C2", "Ab2 Eb3 C4", "F1 - - - - - . . . . C2 - - - . ."),
  chord("Ab/Bb", "Bb1 Ab2", "Eb3 Ab3 C4", "Bb1 - - - - - - - - - . . . . . ."),
  chord("Ab/Bb", "Bb1 Ab2", "Eb3 Ab3 C4", "Bb1 - - - - - - - - - - - . . . ."),
];

const FAR: readonly Shape[] = [
  chord("Gbmaj9", "Gb2 Db3", "F3 Ab3 Bb3", ""),
  chord("Gbmaj9", "Gb2 Db3", "F3 Ab3 Bb3", ""),
  chord("Db9", "Db2 Ab2", "Eb3 Ab3 Eb4", ""),
  chord("Db9", "Db2 Ab2", "Eb3 Ab3 Eb4", ""),
  chord("Gbmaj9", "Gb2 Db3", "F3 Ab3 Bb3", ""),
  chord("Gbmaj9", "Gb2 Db3", "F3 Ab3 Bb3", ""),
  chord("Abm9/Cb", "Cb2 Cb3", "Eb3 Ab3 Eb4", ""),
  chord("Abm9/Cb", "Cb2 Cb3", "Eb3 Ab3 Eb4", ""),
  chord("Dbsus/Ab", "Ab1 Ab2", "Db3 Eb3 Ab3", ""),
  chord("Dbsus/Ab", "Ab1 Ab2", "Db3 Eb3 Ab3", ""),
  chord("Eb9/Bb", "Bb1 Bb2", "Eb3 F3 Bb3", ""),
  chord("Eb9/Bb", "Bb1 Bb2", "Eb3 F3 Bb3", ""),
  chord("Abm6", "Ab1 Ab2", "Eb3 Cb4 Eb4", "", "4 F3 G3"),
  chord("Eb", "Eb2 Bb2", "Eb3 G3 Bb3", ""),
  chord("Bb", "Bb1 F2", "Bb2 F3", ""),
  chord("Bb", "Bb1 F2", "Bb2 F3", ""),
];

const RISE: readonly Shape[] = [
  chord("Bb9", "Bb1 F2", "C3 F3 Bb3", "Bb1 - - - - - - - - - - - . . . ."),
  chord("Bb9", "Bb1 F2", "C3 F3 Bb3", ""),
  chord("Ab9/Bb", "Bb1 F2", "Eb3 Ab3 Bb3", "Bb1 - - - - - - - - - - - . . . ."),
  chord("Ab9/Bb", "Bb1 F2", "Eb3 Ab3 Bb3", ""),
  chord("Bb9", "Bb1 F2", "F3 Bb3 C4", "Bb1 - - - - - - - - - - - . . . ."),
  chord("Bb9", "Bb1 F2", "F3 Bb3 C4", "Bb1 - - - - - - - - - - - . . . ."),
  chord("Ab9/Bb", "Bb1 F2", "Ab3 Bb3 Eb4", "Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . . ."),
  chord("Bb", "Bb1 F2", "F3 Bb3 D4", "Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . . . . ."),
];

const DAY: readonly Shape[] = [
  chord("Eb9", "Eb2 Bb2", "F3 Bb3 F4", "Eb1 . Eb1 . Eb1 . Eb1 . Eb1 . Bb1 - - Eb2 - .", "14 F4 G4"),
  chord("Db9", "Db2 Ab2", "F3 Ab3 Eb4", "Db2 . Db2 . Db2 . Db2 . Db2 . Ab1 - - Db2 - ."),
  chord("Ab9/C", "C2 Ab2", "Eb3 Ab3 Eb4", "C2 . C2 . C2 . C2 . C2 . Eb2 - - Ab1 - ."),
  chord("Fm7", "F2 C3", "Ab3 C4 Eb4", "F1 . F1 . F1 . F1 . F1 . C2 - - Ab1 - ."),
  chord("Bb", "Bb1 F2", "Bb2 F3 Bb3", "Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . F2 - - Bb1 - .", "13 Eb4 D4"),
  chord("Ab9", "Ab1 Ab2", "Eb3 Bb3 Eb4", "Ab1 . Ab1 . Ab1 . Ab1 . Ab1 . Eb2 - - C2 - ."),
  chord("Ab9/Bb", "Bb1 Ab2", "Eb3 Ab3 C4", "Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . Eb2 - - C2 - ."),
];

const MONDAY_BACK = chord("Eb", "Eb2 Bb2", "G3 Bb3 Eb4", "Eb1 . Eb1 . Eb1 . Eb1 . Eb1 . Bb1 - - Eb2 - .");
const MONDAY_SUNG = chord("Eb5", "Eb2 Bb2", "Bb3 Eb4", "Eb1 . Eb1 . Eb1 . Eb1 . Eb1 . Bb1 - - Eb2 - .");
const FRIDAY_SUNG = chord("Bbsus4", "Bb1 F2", "Bb2 F3 Bb3", "Bb1 . Bb1 . Bb1 . Bb1 . Bb1 . F2 - - Bb1 - .");

const place = (bar: number, list: readonly Shape[], count = list.length): Chord[] =>
  Array.from({ length: count }, (_, index) => ({ bar: bar + index, ...list[index % list.length]! }));

const calendar = (bar: number, count: number): Chord[] =>
  Array.from({ length: count }, (_, index) => ({ bar: bar + index, ...DAY[(bar + index) % 7]! }));

export const chords: readonly Chord[] = [
  ...place(0, WEEK, STOP),
  ...place(STOP, PRE),
  ...place(DROP1, CHORUS),
  ...place(ROLL1, ROLL, VERSE2 - ROLL1 - 2),
  ...place(VERSE2 - 2, [RISE[2]!, RISE[2]!]),
  ...place(VERSE2, HOME),
  ...place(PRE2, [OPEN_HOME, ...PRE.slice(1)]),
  ...place(DROP2, CHORUS),
  ...place(BRIDGE, FAR),
  ...place(STEPS, RISE),
  ...place(SILENCE, [PRE[7]!]),
  ...place(DROP3, [MONDAY_BACK]),
  ...calendar(DROP3 + 1, 3),
  ...place(DROP3 + 4, [FRIDAY_SUNG]),
  ...calendar(DROP3 + 5, 2),
  ...place(DROP3 + 7, [MONDAY_SUNG]),
  ...calendar(DROP3 + 8, 4),
  ...place(DROP3 + 12, CHORUS.slice(12)),
  ...calendar(CHANT, LAST - CHANT),
  ...place(LAST, WEEK, CLIMB - LAST),
  ...place(CLIMB, [PRE[7]!, PRE[7]!]),
];

const byBar = new Map(chords.map((item) => [item.bar, item]));

export const chordAt = (bar: number): Chord => {
  const found = byBar.get(bar);
  if (found === undefined) throw new Error("和音のない小節です: " + String(bar));
  return found;
};
