import { at, midi, sections, type Note } from "../../../common/src/index.ts";

export const BPM = 174;
export const TAIL = 6;

export const plan = sections([
  ["afterslip", 16],
  ["drowsing", 16],
  ["drop1", 32],
  ["strain", 16],
  ["tremor", 32],
  ["drop2", 32],
  ["ascent", 32],
  ["waking", 16],
]);

export type Chord = {
  bar: number;
  bars: number;
  name: string;
  voices: readonly [number, number, number, number];
  bass: number;
  root: string;
  late?: { step: number; from: number };
};

type Row = readonly [name: string, voices: string, bass: string];

const FLAT: readonly Row[] = [
  ["Dbmaj9", "Ab3 C4 F4 Eb5", "Db2"],
  ["Cm11", "G3 C4 F4 Eb5", "C2"],
  ["Fm7", "Ab3 C4 F4 Eb5", "F1"],
  ["Eb6/9", "G3 C4 F4 Eb5", "Eb2"],
];

const STRAINED: readonly Row[] = [
  ["Dbmaj9#5", "A3 C4 F4 Eb5", "Db2"],
  ["Cm11", "G3 C4 F4 Eb5", "C2"],
  ["F7", "A3 C4 F4 Eb5", "F1"],
  ["Eb6/9", "G3 C4 F4 Eb5", "Eb2"],
];

const CROSSING: readonly Row[] = [
  ["Fmaj7", "A3 C4 F4 E5", "F1"],
  ["Cadd11", "G3 C4 F4 E5", "C2"],
  ["Bbmaj9#11", "A3 C4 F4 E5", "Bb1"],
  ["Cadd11", "G3 C4 F4 E5", "C2"],
  ["Dm9", "A3 C4 F4 E5", "D2"],
  ["Cadd11", "G3 C4 F4 E5", "C2"],
  ["Bbmaj9#11", "A3 C4 F4 E5", "Bb1"],
  ["Cadd11", "G3 C4 F4 E5", "C2"],
  ["Fmaj7#11", "A3 C4 F4 E5", "F1"],
  ["G13sus", "G3 C4 F4 E5", "G1"],
  ["Dm9", "A3 C4 F4 E5", "D2"],
  ["G13sus", "G3 C4 F4 E5", "G1"],
  ["D9", "A3 C4 F#4 E5", "D2"],
  ["Cadd#11", "G3 C4 F#4 E5", "C2"],
  ["A6", "A3 C#4 F#4 E5", "A1"],
  ["A13", "G3 C#4 F#4 E5", "A1"],
];

const SHARP: readonly Row[] = [
  ["Dmaj9", "A3 C#4 F#4 E5", "D2"],
  ["C#m11", "G#3 C#4 F#4 E5", "C#2"],
  ["F#m7", "A3 C#4 F#4 E5", "F#1"],
  ["E6/9", "G#3 C#4 F#4 E5", "E2"],
];

const RISING: readonly Row[] = [
  ["Bm11", "A3 C#4 F#4 E5", "B1"],
  ["C#m11", "G#3 C#4 F#4 E5", "C#2"],
  ["Dmaj9", "A3 C#4 F#4 E5", "D2"],
  ["E6/9", "G#3 C#4 F#4 E5", "E2"],
];

const RELEASED: readonly Row[] = [
  ["Dmaj9", "A3 C#4 F#4 E5", "D2"],
  ["C#m11", "G#3 C#4 F#4 E5", "C#2"],
  ["F#m7", "A3 C#4 F#4 E5", "F#1"],
  ["E6/9", "G#3 C#4 F#4 E5", "E2"],
  ["Dmaj9", "A3 C#4 F#4 E5", "D2"],
  ["A6", "A3 C#4 F#4 E5", "A1"],
];

const rows: readonly Row[] = [
  ...Array.from({ length: 8 }, () => FLAT).flat(),
  ...STRAINED,
  ...STRAINED,
  ...CROSSING,
  ...Array.from({ length: 4 }, () => SHARP).flat(),
  ...Array.from({ length: 3 }, () => RISING).flat(),
  ["F#m7", "A3 C#4 F#4 E5", "F#1"],
  ["C#m11", "G#3 C#4 F#4 E5", "C#2"],
  ["Dmaj9", "A3 C#4 F#4 E5", "D2"],
  ["E6/9", "G#3 C#4 F#4 E5", "E2"],
  ...RELEASED,
];

const NINTH_FIRST = new Set(["Fm7", "F7", "F#m7"]);
export const THIRD_AT = 22;

export const chords: readonly Chord[] = rows.map(([name, voices, bass], index) => {
  const [low = 0, second = 0, third = 0, top = 0] = voices.split(" ").map(midi);
  const chord: Chord = { bar: index * 2, bars: 2, name, voices: [low, second, third, top], bass: midi(bass), root: bass };
  const before = rows[index - 1]?.[1].split(" ")[0];
  return NINTH_FIRST.has(name) && before !== undefined ? { ...chord, late: { step: at(index * 2, THIRD_AT), from: midi(before) } } : chord;
});

export const CHORD_END = rows.length * 2;

export const chordAt = (bar: number): Chord => {
  const found = chords[Math.floor(bar / 2)];
  if (found === undefined) throw new Error("和音がありません: " + String(bar));
  return found;
};

export type Slip = { voice: 0 | 1 | 2 | 3 | "bass"; step: number; len: number; from: number; to: number };

const planned: readonly Slip[] = [
  { voice: 0, step: at(65), len: 14, from: midi("Ab3"), to: midi("A3") },
  { voice: 3, step: at(81), len: 14, from: midi("Eb5"), to: midi("E5") },
  { voice: "bass", step: at(89), len: 12, from: midi("Db2"), to: midi("D2") },
  { voice: 2, step: at(105), len: 14, from: midi("F4"), to: midi("F#4") },
  { voice: 1, step: at(109), len: 14, from: midi("C4"), to: midi("C#4") },
];

const spoken: readonly Slip[] = chords.flatMap((chord) =>
  chord.late === undefined ? [] : [{ voice: 0 as const, step: chord.late.step, len: 3, from: chord.late.from, to: chord.voices[0] }],
);

export const slips: readonly Slip[] = [...planned, ...spoken].toSorted((first, second) => first.step - second.step);

export const isPlanned = (slip: Slip): boolean => planned.includes(slip);

export type Line = Note & { slip?: { step: number; len: number; to: number } };

export const voiceLines = (fromBar: number, toBar: number): [Line[], Line[], Line[], Line[]] => {
  const lines: [Line[], Line[], Line[], Line[]] = [[], [], [], []];
  for (const chord of chords) {
    if (chord.bar < fromBar || chord.bar >= toBar) continue;
    ([0, 1, 2, 3] as const).forEach((voice) => {
      const slip = slips.find((item) => item.voice === voice && item.step >= at(chord.bar) && item.step < at(chord.bar + chord.bars));
      const start = at(chord.bar);
      const end = at(chord.bar + chord.bars) - 0.5;
      if (slip === undefined || slip.step === start) {
        lines[voice].push({ step: start, len: end - start, midi: chord.voices[voice], vel: 0.8 });
      } else {
        lines[voice].push({ step: start, len: slip.step - start, midi: slip.from, vel: 0.8, slip: { step: slip.step, len: slip.len, to: slip.to } });
        lines[voice].push({ step: slip.step, len: end - slip.step, midi: slip.to, vel: 0.8, tag: isPlanned(slip) ? "slip" : "settle" });
      }
    });
  }
  return lines;
};
