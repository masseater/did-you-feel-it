import { ask, at, byTime, hits, hz, knockAt, loosen, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { BARS, BPM, E1, FIFTH, LONG_LINE_HZ, NEUTRAL, barOf } from "./plan.ts";
import { quoted } from "./quotes.ts";
import type { RingNote, Shade } from "./ring.ts";

export const TRACK = 12;

const THEME = barOf("theme");
const DROP1 = barOf("drop1a");
const HOLLOW = barOf("hollow");
const BREAK = barOf("break");
const GATHER = barOf("gather");
const DROP2 = barOf("drop2a");
const SUBTRACT = barOf("subtract");
const CONVERGE = barOf("converge");
export const CHORD = barOf("chord");
export const EARTH_BAR = barOf("earth");
const E3 = 52;

export const HEADS = [DROP1, DROP1 + 16, DROP2, DROP2 + 16, DROP2 + 32] as const;
export const DROPS = [DROP1, DROP2] as const;
export const EVERY_EIGHT = [DROP1, DROP1 + 8, DROP1 + 16, DROP1 + 24, DROP2, DROP2 + 8, DROP2 + 16, DROP2 + 24, DROP2 + 32, DROP2 + 40] as const;

type Close = { arrive: number; kind: "fill" | "half" | "wide" | "question" | "hold"; by?: "snare" | "organ" | "kick" | "bell" };

const CLOSES: readonly Close[] = [
  { arrive: 40, kind: "fill", by: "snare" },
  { arrive: 48, kind: "half", by: "snare" },
  { arrive: 56, kind: "fill", by: "snare" },
  { arrive: 64, kind: "question" },
  { arrive: 112, kind: "fill", by: "organ" },
  { arrive: 120, kind: "half", by: "kick" },
  { arrive: 128, kind: "fill", by: "bell" },
  { arrive: 136, kind: "half", by: "organ" },
  { arrive: 144, kind: "wide", by: "bell" },
  { arrive: 152, kind: "hold" },
];

const LENGTHS = { fill: 16, question: 16, half: 8, wide: 32, hold: 0 } as const;

const quietFrom = ({ arrive, kind }: Close): number => at(arrive) - LENGTHS[kind];

export const EXPOSED: ReadonlyArray<readonly [from: number, to: number]> = [
  ...CLOSES.filter(({ kind }) => kind !== "hold").map((close): readonly [number, number] => [quietFrom(close) + (close.kind === "half" ? 0 : 3), at(close.arrive)]),
  [at(SUBTRACT), at(SUBTRACT + 2)],
];

const held = (perBar: number): RingNote["split"] => [
  [0, perBar],
  ...CLOSES.filter(({ kind }) => kind !== "hold").flatMap((close): Array<readonly [number, number]> => [
    [quietFrom(close), 0],
    [at(close.arrive), perBar],
  ]),
];

type Timed = { step: number };

const closed = <T extends Timed>(list: readonly T[]): T[] =>
  list.filter((event) => !CLOSES.some((close) => event.step >= quietFrom(close) && event.step < at(close.arrive)));

const hushed = <T extends Timed>(list: readonly T[]): T[] =>
  list.filter((event) => !HEADS.some((bar) => event.step > at(bar) && event.step < at(bar, 4)));

export type Chord = "N" | "Em" | "C" | "Am" | "E" | "Eo" | "Cm" | "A";
export type Span = { step: number; len: number; chord: Chord };

const spacingOf = (perBar: number): number => (perBar * BPM) / 240;

const offsetBy = (midi: number, perBar: number, share: number): number => 69 + 12 * Math.log2((hz(midi) + spacingOf(perBar) * share) / 440);

const MINOR = [1, 0.22] as const;
const MAJOR = [0.22, 1] as const;
const EVEN = [1, 1] as const;

type Voicing = { label: number; center: number; weights: readonly number[]; split: number; fifth: number };

const VOICINGS: Record<Chord, Voicing> = {
  N: { label: E3 + NEUTRAL, center: E3 + NEUTRAL, weights: EVEN, split: 16, fifth: E3 + FIFTH },
  Em: { label: 55, center: E3 + NEUTRAL, weights: MINOR, split: 16, fifth: 59 },
  C: { label: 55, center: E3 + NEUTRAL, weights: MINOR, split: 16, fifth: 59 },
  Am: { label: 60, center: offsetBy(60, 16, 0.5), weights: MINOR, split: 16, fifth: 57 },
  E: { label: 56, center: E3 + NEUTRAL, weights: MAJOR, split: 16, fifth: 59 },
  Eo: { label: 54, center: 54, weights: EVEN, split: 8, fifth: 59 },
  Cm: { label: 56, center: E3 + NEUTRAL, weights: MAJOR, split: 16, fifth: 59 },
  A: { label: 61, center: offsetBy(61, 16, -0.5), weights: MAJOR, split: 16, fifth: 57 },
};

const progress = (bar: number, names: string): Span[] =>
  names.split(/\s+/u).flatMap((name, index): Span[] => {
    const step = at(bar + index);
    const [first, second] = name.split("/");
    if (second === undefined) return [{ step, len: 16, chord: name as Chord }];
    return [
      { step, len: 8, chord: first as Chord },
      { step: step + 8, len: 8, chord: second as Chord },
    ];
  });

const joined = (spans: readonly Span[]): Span[] =>
  spans.reduce<Span[]>((list, span) => {
    const last = list.at(-1);
    if (last !== undefined && last.chord === span.chord && last.step + last.len === span.step) {
      list[list.length - 1] = { ...last, len: last.len + span.len };
      return list;
    }
    return [...list, span];
  }, []);

export const HARMONY: readonly Span[] = joined([
  ...progress(0, "N N N N N N N N Em Em C C Am Am Eo E"),
  ...progress(THEME, "Em Em C C Am Am Eo E Em Em C C Am Am Eo E"),
  ...progress(DROP1, "Eo Eo C C Am Am Eo N Eo Eo C C Am Am Eo Eo/N"),
  ...progress(DROP1 + 16, "Eo Eo C C Am Am Eo N Eo Eo C C Am Am Eo N"),
  ...progress(HOLLOW, "N N C C Am Am Eo N"),
  ...progress(BREAK, "Em Em C C Am Am Eo E Em Em C C Am Am Eo E Em Em C C Am Am Eo E"),
  ...progress(DROP2, "Em Em C C Am Am Eo N Em Em C C Am Am Eo E/N"),
  ...progress(DROP2 + 16, "Cm Cm A A Am Am Eo N Cm Cm A A Am Am Eo E/N"),
  ...progress(DROP2 + 32, "Em Em C C Am Am Eo Eo Em Em C C Am Am Eo E"),
  ...progress(SUBTRACT, "N N"),
]);

const END = at(BARS);
const FIVE = [0.35, 0.6, 1, 0.6, 0.35] as const;

const LANDING = 12 * Math.log2(LONG_LINE_HZ / E1);
const STILL: RingNote["split"] = [
  [0, 1],
  [at(CHORD), 0],
];
const SINK = { from: at(EARTH_BAR + 2), to: at(EARTH_BAR + 11) } as const;
const SWELL: Shade = [
  [0, 0.7],
  [at(THEME - 1), 0.7],
  [at(THEME), 1],
  [at(BREAK - 1), 1],
  [at(BREAK), 0.7],
  [at(GATHER - 1), 0.7],
  [at(GATHER), 1],
];

export const ROOT: readonly RingNote[] = [
  { step: 0, len: END, midi: 52, vel: 0.62, split: STILL, weights: FIVE, depth: SWELL, spread: 0.55, attackSec: 0.02, releaseSec: 5, slide: { ...SINK, midi: 52 + LANDING } },
  { step: 0, len: at(DROP1), midi: 40, vel: 0.62, split: 1, weights: FIVE, depth: SWELL, spread: 0.3, attackSec: 0.01, releaseSec: 0.2 },
  { step: at(HOLLOW), len: at(DROP2 - HOLLOW), midi: 40, vel: 0.5, split: 1, weights: FIVE, depth: SWELL, spread: 0.3, attackSec: 0.4, releaseSec: 0.1 },
  { step: at(SUBTRACT), len: at(BARS - SUBTRACT), midi: 40, vel: 0.55, split: STILL, weights: FIVE, spread: 0.3, attackSec: 0.02, releaseSec: 5, slide: { ...SINK, midi: 40 + LANDING } },
  { step: 0, len: at(GATHER), midi: 64, vel: 0.34, split: 1, weights: FIVE, depth: SWELL, spread: 0.75, attackSec: 0.02, releaseSec: 0.4 },
  { step: at(DROP2), len: at(SUBTRACT + 2 - DROP2), midi: 64, vel: 0.34, split: 1, weights: FIVE, spread: 0.75, attackSec: 0.02, releaseSec: 0.8 },
];

export const THIRD: readonly RingNote[] = HARMONY.flatMap(({ step, len, chord }, index): RingNote[] => {
  const { center, weights, split } = VOICINGS[chord];
  const before = HARMONY[index - 1];
  const shared = { step, len, split: held(split), weights, attackSec: 0.025, releaseSec: 0.16 };
  const arrives = (octave: number): Partial<RingNote> & { midi: number } =>
    chord === "N" && before?.chord === "Eo"
      ? { midi: 54 + octave, slide: { from: step + 1, to: step + 4, midi: center + octave } }
      : { midi: center + octave };
  return [
    { ...shared, ...arrives(0), vel: 0.62, spread: 0.55 },
    { ...shared, ...arrives(12), vel: 0.3, spread: 0.85 },
  ];
});

export const FIFTHS: readonly RingNote[] = HARMONY.flatMap(({ step, len, chord }): RingNote[] => {
  const shared = { step, len, split: held(4), weights: EVEN, attackSec: 0.025, releaseSec: 0.16 };
  return [
    { ...shared, midi: VOICINGS[chord].fifth, vel: 0.5, spread: 0.4 },
    { ...shared, midi: VOICINGS[chord].fifth + 12, vel: 0.2, spread: 0.7 },
  ];
});

export const plain = (list: readonly RingNote[]): Note[] =>
  list.flatMap(({ step, len, midi, vel, slide }): Note[] => {
    if (slide === undefined || slide.from >= step + len) return [{ step, len, midi, vel }];
    const middle = Math.round((slide.from + slide.to) / 2);
    return [
      { step, len: middle - step, midi, vel },
      { step: middle, len: step + len - middle, midi: slide.midi, vel, glide: true },
    ];
  });

export const THIRD_LABELS: readonly Note[] = HARMONY.flatMap(({ step, len, chord }) => [
  { step, len, midi: VOICINGS[chord].label, vel: 0.62 },
  { step, len, midi: VOICINGS[chord].label + 12, vel: 0.3 },
]);

type Tonic = { track: number; name: string; asks: string; target: number; moves: number };

const E = { low: 40, mid: 52, high: 64, top: 76, air: 88 } as const;

export const TONICS: readonly Tonic[] = [
  { track: 1, name: "D3", asks: "D4", target: E.mid, moves: 1 },
  { track: 2, name: "B6", asks: "F#4", target: E.air + FIFTH, moves: 3 },
  { track: 3, name: "F#5", asks: "C#4", target: E.top + NEUTRAL, moves: 4 },
  { track: 4, name: "G#5", asks: "D#5", target: E.top + NEUTRAL, moves: 5 },
  { track: 5, name: "G3", asks: "D5", target: E.mid + NEUTRAL, moves: 5 },
  { track: 6, name: "F6", asks: "F4", target: E.air, moves: 0 },
  { track: 7, name: "C4", asks: "G4", target: E.mid + FIFTH, moves: 2 },
  { track: 8, name: "A2", asks: "E4", target: E.low + FIFTH, moves: 3 },
  { track: 9, name: "A#4", asks: "F2", target: E.high + FIFTH, moves: 1 },
  { track: 10, name: "C#6", asks: "G#5", target: E.top + FIFTH, moves: 2 },
  { track: 11, name: "D#5", asks: "A#4", target: E.top, moves: 0 },
  { track: 12, name: "E2", asks: "B4", target: E.low, moves: 0 },
];

const sized = (midi: number, vel: number): number => vel * 10 ** ((-0.2 * Math.max(0, midi - 62)) / 20);

const pitchOf = (name: string): number => notes(name)[0]!.midi;

const HURRY: Array<readonly [number, number]> = [
  [0, 1],
  [at(GATHER), 8],
  [at(GATHER + 2), 16],
  [at(GATHER + 4), 32],
  [at(GATHER + 6), 64],
  [at(GATHER + 7, 8), 16],
];

export const PILE: readonly RingNote[] = TONICS.map(({ name, target }, index): RingNote => {
  const step = at(GATHER) + index * 8;
  return {
    step,
    len: at(DROP2) - step,
    midi: pitchOf(name),
    vel: sized(pitchOf(name), 0.34),
    split: HURRY,
    weights: EVEN,
    spread: 0.9,
    attackSec: 0.01,
    releaseSec: 0.05,
    slide: { from: at(GATHER + 6, 4), to: at(GATHER + 7, 8), midi: target },
  };
});

export const AFTERSHOCKS: readonly Hit[] = loosen(CHORD, { unit: 16, vel: 1, softer: 0.84 });

const SLOWING = [16, 12, 8, 4, 2, 1] as const;

const CALM: ReadonlyArray<readonly [number, number]> = [
  [0, 16],
  ...AFTERSHOCKS.map((hit, index): readonly [number, number] => [hit.step, SLOWING[index]!]),
  [at(CHORD), 0],
];

const leaves = (target: number): number => {
  const above = (target - E.low) % 12;
  if (above < 1 || above > 11) return at(CHORD + 6, 8);
  return above < 5 ? at(CHORD + 4) : at(CHORD + 5, 8);
};

export const LEFT_BEHIND: readonly RingNote[] = TONICS.map(({ name, target, moves }, index): RingNote => {
  const step = at(SUBTRACT + 2 + index * 2);
  const shaken = AFTERSHOCKS[moves]!.step;
  const next = AFTERSHOCKS[moves + 1]?.step ?? at(CHORD);
  return {
    step,
    len: leaves(target) - step,
    midi: pitchOf(name),
    vel: sized(pitchOf(name), 0.3),
    split: CALM,
    weights: EVEN,
    spread: 0.8,
    attackSec: 1.2,
    releaseSec: 2.4,
    slide: { from: shaken, to: shaken + Math.max(12, (next - shaken) * 0.7), midi: target },
  };
});

export const EARTH_CHORD: readonly RingNote[] = [
  { midi: E.high, vel: 0.3, len: at(6), releaseSec: 2.4 },
  { midi: E.mid + NEUTRAL, vel: 0.62, len: at(4), releaseSec: 2.2 },
  { midi: E.high + NEUTRAL, vel: 0.24, len: at(3, 8), releaseSec: 2 },
  { midi: E.mid + FIFTH, vel: 0.52, len: at(5), releaseSec: 2.4 },
  { midi: E.high + FIFTH, vel: 0.18, len: at(4, 8), releaseSec: 2 },
].map((item) => ({ ...item, step: at(CHORD), split: 0, weights: [1], spread: 0, attackSec: 0.4 }));

const A1 = "E5 - - B4 - - E5 - | G5 - - - - - - -";
const A2 = "E5 - - B4 - - E5 - | G5 - - - F#5 - - -";
const A3 = "E5 - - C5 - - E5 - | A5 - - - G5 - - -";
const A4 = "E5 - - B4 - - E5 - | G#5 - - - - - - -";
const B1 = "E5 - - B4 - - E5 - | B5 - - - - - - -";
const B2 = "B5 - - A5 - - G5 - | G5 - - - F#5 - - -";
const B3 = "E5 - - C5 - - E5 - | C6 - - - B5 - - -";
const B4 = "B5 - - A5 - - G#5 - | G#5 - - - - - - -";
const D2 = "E5 - - C#5 - - E5 - | C#6 - - - B5 - - -";
const D5 = "G#5 - - E5 - - G#5 - | B5 - - - - - - -";
const D6 = "C#6 - - B5 - - C#6 - | E6 - - - - - - -";
const D7 = "E6 - - C6 - - E6 - | C6 - - - B5 - - -";
const F5 = "B5 - - G5 - - B5 - | D6 - - - - - - -";
const F6 = "E6! - - D6! - - E6! - | G6! - - - - - - -";
const F7 = "E6! - - D6! - - C6! - | C6! - - - B5! - - -";

const phrase = (bar: number, lines: readonly string[]): Note[] => lines.flatMap((line, index) => notes(line, { bar: bar + index * 2, res: 2 }));

const settling = (list: readonly Note[], atLeast: number): Note[] => list.map((note) => (note.len >= atLeast ? { ...note, tag: "settle" } : note));

const cutAt = (list: readonly Note[], steps: readonly number[]): Note[] =>
  list.map((note) => {
    const stop = steps.find((step) => note.step < step && note.step + note.len > step);
    return stop === undefined ? note : { ...note, len: stop - note.step };
  });

const FIRST = [A1, A2, A3, A4] as const;
const SECOND = [B1, B2, B3, B4] as const;

const inDrop = (bar: number, lines: readonly string[]): Note[] => {
  const stops = EXPOSED.filter(([from, to]) => to - from < 17).map(([from]) => from + 1);
  return settling(cutAt(phrase(bar, lines), stops), 14).filter((note) => note.len > 0);
};

export const MELODY = {
  ring: settling(phrase(8, FIRST), 14),
  theme: settling(phrase(THEME, [...FIRST, ...SECOND]), 14),
  answer: settling(
    [
      ...[DROP1 + 16, DROP1 + 24].flatMap((bar) => [
        ...notes("E5 - - B4 - - E5 -", { bar: bar + 1, res: 2 }),
        ...notes("E5 - - B4 - - E5 -", { bar: bar + 3, res: 2 }),
        ...notes("E5 - - C5 - - E5 -", { bar: bar + 5, res: 2 }),
      ]),
      ...notes("B5 - - F#5 - - B5 - | G5 - - - A5 - - -", { bar: DROP1 + 25, res: 2, vel: 0.85 }),
      ...notes("B5 - - G5 - - B5 - | A5 - - - B5 - - -", { bar: DROP1 + 27, res: 2, vel: 0.85 }),
      ...notes("C6 - - A5 - - C6 - | B5 - - - - - - -", { bar: DROP1 + 29, res: 2, vel: 0.85 }),
    ],
    14,
  ),
  solo: settling(phrase(BREAK, FIRST), 14),
  hymn: phrase(BREAK + 8, [...FIRST, ...SECOND]),
  drop2a: inDrop(DROP2, [...FIRST, ...SECOND]),
  drop2b: inDrop(DROP2 + 16, [A4, D2, B3, B4, D5, D6, D7, B4]),
  drop2c: inDrop(DROP2 + 32, [...FIRST, F5, F6, F7, B4]),
} as const;

export const HYMN = {
  alto: phrase(BREAK + 8, [
    "G4 - - - - - - - | B4 - - - A4 - - -",
    "G4 - - - - - - - | E4 - - - - - - -",
    "A4 - - - - - - - | C5 - - - - - - -",
    "F#4 - - - - - - - | G#4 - - - - - - -",
    "G4 - - - B4 - - - | E5 - - - D5 - - -",
    "E5 - - - - - - - | E5 - - - B4 - - -",
    "A4 - - - - - - - | A5 - - - E5 - - -",
    "E5 - - - - - B4 - | E5 - - - - - - -",
  ]),
  tenor: phrase(BREAK + 8, [
    "B3 - - - - - - - | E4 - - - D4 - - -",
    "E4 - - - - - - - | B3 - - - - - - -",
    "E4 - - - - - - - | E4 - - - - - - -",
    "E4 - - - - - - - | E4 - - - - - - -",
    "E4 - - - - - - - | G4 - - - - - - -",
    "G4 - - - - - - - | B4 - - - G4 - - -",
    "E4 - - - - - - - | E4 - - - C5 - - -",
    "F#4 - - - - - - - | G#4 - - - - - - -",
  ]),
  bass: phrase(BREAK + 8, [
    "E3 - - - - - - - | E3 - - - D3 - - -",
    "C3 - - - - - - - | C3 - - - B2 - - -",
    "A2 - - - - - - - | A2 - - - C3 - - -",
    "E3 - - - - - - - | E2 - - - - - - -",
    "E3 - - - - - - - | E3 - - - D3 - - -",
    "C3 - - - - - - - | C3 - - - B2 - - -",
    "A2 - - - - - - - | A2 - - - A2 - - -",
    "E3 - - - - - - - | E2 - - - - - - -",
  ]),
} as const;

const bar = (pattern: string, place: number, tag?: string): Note[] => notes(pattern, { bar: place, ...(tag === undefined ? {} : { tag }) });

const blue = (list: readonly Note[]): Note[] => list.map((note) => (note.midi === 31 ? { ...note, midi: 28 + NEUTRAL, glide: true } : note));

const riff = (from: number, answered: boolean): Note[] => [
  ...blue(bar("E1 - G1 - - A1 - - - B1 - - - - D2 -", from)),
  ...bar(answered ? "E1 - - - - - - - - ~G1 - - - - . ." : "E1 - - - - - - - - - - - - - . .", from + 1, "settle"),
  ...bar("C2 - B1 - - A1 - - - G1 - - - - E1 -", from + 2),
  ...bar(answered ? "C2 - - - - - - - - ~G1 - - - - . ." : "C2 - - - - - - - - - - - - - . .", from + 3, "settle"),
  ...bar("A1 - C2 - - D2 - - - E2 - - - - G2 -", from + 4),
  ...bar(answered ? "A1 - - - - - - - - ~E1 - - - - . ." : "A1 - - - - - - - - - - - - - . .", from + 5, "settle"),
  ...blue(bar("E1 - G1 - - A1 - - - B1 - - - - D#2 -", from + 6)),
];

const roll = (from: number, lines: readonly (readonly [string, string])[]): Note[] =>
  lines.flatMap(([held, moving], index) => [...bar(held, from + index * 2), ...bar(moving, from + index * 2 + 1)]);

const ROLL = [
  ["E1 - - - - - - - - - - - - - . .", "E1 - . E1 - . G1 - - A1 - - - . B1 ."],
  ["C2 - - - - - - - - - - - - - . .", "C2 - . C2 - . B1 - - A1 - - - . G1 ."],
  ["A1 - - - - - - - - - - - - - . .", "A1 - . A1 - . C2 - - D2 - - - . E2 ."],
] as const;

const ROLL_HIGH = [
  ["C#2 - - - - - - - - - - - - - . .", "C#2 - . C#2 - . B1 - - G#1 - - - . B1 ."],
  ["A1 - - - - - - - - - - - - - . .", "A1 - . A1 - . B1 - - C#2 - - - . E2 ."],
  ["A1 - - - - - - - - - - - - - . .", "A1 - . A1 - . C2 - - D2 - - - . E2 ."],
] as const;

const LAST_WORD = "E1 - - - . . . . . . . . . . . .";
const HALF_WORD = "E1 - - - - - - . . . . . . . . .";

const stammer = (place: number, unit = 1): Note[] => {
  const steps = loosen(place + unit, { unit, vel: 0.95, softer: 0.88 });
  return steps.map((hit, index) => ({ step: hit.step, len: Math.min(2.4, (steps[index + 1]?.step ?? at(place + unit)) - hit.step) * 0.86, midi: 28, vel: hit.vel, tag: "loosen" }));
};

const openings = (list: readonly Note[]): Note[] =>
  hushed(list).map((note) => (HEADS.some((head) => note.step === at(head)) ? { ...note, len: Math.min(note.len, 1.5) } : note));

const resume = (head: number, name: string, len: number): Note[] => [{ step: at(head, 4), len, midi: pitchOf(name), vel: 0.8 }];

export const WALKED: readonly Note[] = ["E2", "E2", "C3", "C3", "A2", "A2", "E2", "E2", "E2", "E2", "C3", "C3", "A2", "A2", "E2", "E2"].flatMap((name, index) =>
  bar(name + " - - - - - - - - - - - - - - .", THEME + index),
);

export const BASS = {
  drop1a: openings([...riff(DROP1, false), ...bar(LAST_WORD, DROP1 + 7), ...riff(DROP1 + 8, true), ...bar(HALF_WORD, DROP1 + 15)]),
  drop1b: openings([...riff(DROP1 + 16, true), ...stammer(DROP1 + 23), ...riff(DROP1 + 24, true), ...bar(LAST_WORD, DROP1 + 31)]),
  drop2a: [
    ...openings([...roll(DROP2, ROLL), ...bar("E1 - - - - - - - - - - - - - . .", DROP2 + 6), ...bar(LAST_WORD, DROP2 + 7)]),
    ...resume(DROP2, "E1", 10),
    ...roll(DROP2 + 8, ROLL),
    ...bar("E1 - - - - - - - - - - - - - . .", DROP2 + 14),
    ...bar(HALF_WORD, DROP2 + 15),
  ],
  drop2b: [
    ...openings([...roll(DROP2 + 16, ROLL_HIGH), ...bar("E1 - - - - - - - - - - - - - . .", DROP2 + 22), ...stammer(DROP2 + 23)]),
    ...resume(DROP2 + 16, "C#2", 10),
    ...roll(DROP2 + 24, ROLL_HIGH),
    ...bar("E1 - - - - - - - - - - - - - . .", DROP2 + 30),
    ...bar(HALF_WORD, DROP2 + 31),
  ],
  drop2c: [
    ...openings([...riff(DROP2 + 32, true).filter((note) => note.step < at(DROP2 + 38)), ...stammer(DROP2 + 38, 2)]),
    ...roll(DROP2 + 40, ROLL),
    ...bar("E1 - - - - - - - - - - - - - . .", DROP2 + 46, "settle"),
    ...bar("E1 - - - - - - - - - - - - - . .", DROP2 + 47, "settle"),
  ],
} as const;

export const DROP_BASS: readonly Note[] = byTime(BASS.drop1a, BASS.drop1b, BASS.drop2a, BASS.drop2b, BASS.drop2c);
export const REED_BASS: readonly Note[] = byTime(BASS.drop1b, BASS.drop2c);

export const QUESTIONS = [
  { ...ask(at(DROP1 + 31), 71), step: at(DROP1 + 31), voice: "flute" },
  { ...ask(at(SUBTRACT), 71), step: at(SUBTRACT), voice: "lead" },
  { ...ask(at(EARTH_BAR), 59), step: at(EARTH_BAR), voice: "last" },
] as const;

export const LAST_QUESTION = QUESTIONS[2];

const RECORDED = quoted();

export const QUOTES = TONICS.slice(0, 11).map(({ track, asks }, index) => {
  const step = at(SUBTRACT + 2 + index * 2);
  const recorded = RECORDED.find((quote) => quote.track === track);
  const top = recorded?.pitches[0] ?? pitchOf(asks);
  const fall = recorded === undefined ? (track === 6 ? 12 : 5) : top - recorded.pitches[3]!;
  return { track, step, recorded: recorded !== undefined, ...ask(step, top, { fall, unit: recorded?.unit ?? 1 }) };
});

export const SCRATCHES: readonly Hit[] = byTime(
  HEADS.map((head): Hit => ({ step: at(head, 1.6), vel: 0.65, tag: "needle", free: true })),
  [...QUESTIONS, ...QUOTES.filter(({ recorded }) => !recorded)].map(({ stroke }) => stroke),
);

export const KNOCKS: readonly Hit[] = DROPS.map((drop) => ({ ...knockAt(TRACK, drop), vel: 1 }));

const LATE = [DROP2, DROP2 + 8, DROP2 + 16, DROP2 + 24, DROP2 + 32, DROP2 + 40] as const;
const EARLY = [DROP1, DROP1 + 8, DROP1 + 16, DROP1 + 24] as const;

const rows = (patterns: readonly string[], from: number, vel = 1): Hit[] => patterns.flatMap((pattern, index) => hits(pattern, { bar: from + index, vel }));

const same = (pattern: string, count: number): string[] => Array.from({ length: count }, () => pattern);

const until = (list: readonly Hit[], end: number): Hit[] => list.filter((hit) => hit.step < at(end));

const KICK_ONE = [
  "X........X....x.",
  "X.....x...X.....",
  "X........X....x.",
  "X.....x...X..x..",
  "X........X....x.",
  "X.....x...X.....",
  "X........X....x.",
  "X.....x...X..x..",
];

const KICK_TWO = [
  "X..x......X.....",
  "X..x..x...X..x..",
  "X..x......X.....",
  "X.....x...X..x..",
  "X..x......X.....",
  "X..x..x...X..x..",
  "X..x......X..x..",
  "X..x......X.....",
];

const GHOST_ONE = [
  ".......g.o.....g",
  ".......g.....g..",
  ".......g.o.....g",
  "..g....g......g.",
  ".......g.o.....g",
  ".......g.....g..",
  ".......g.o.....g",
  "..g....g.o....g.",
];

const GHOST_TWO = [
  "..g....o.g....go",
  ".......o.o...g.g",
  "..g....o.g....go",
  "..g....o.o....go",
  "..g....o.g....go",
  ".......o.o...g.g",
  "..g....o.g....go",
  "..g....o.o..g.go",
];

const SNARES = same("....X.......X...", 8);
const STEADY = same("8.4.8.4.8.4.8.4.", 8);
const BUSY = same("7252724272527242", 8);

const firstBeat = (list: readonly Hit[]): Hit[] =>
  byTime(
    list,
    CLOSES.filter(({ kind }) => LENGTHS[kind] >= 16).map((close): Hit => ({ step: quietFrom(close), vel: 1 })),
  );

const looseBy = (wanted: Close["by"], options: { vel: number; softer: number }): Hit[] =>
  CLOSES.filter(({ by }) => by === wanted).flatMap(({ arrive, kind }) => loosen(arrive, { unit: LENGTHS[kind] / 16, ...options }));

export const FILL: readonly Hit[] = byTime(looseBy("snare", { vel: 0.95, softer: 0.86 }), loosen(BREAK, { unit: 2, vel: 0.9, softer: 0.8 }));
export const FILL_KICK: readonly Hit[] = byTime(looseBy("kick", { vel: 1, softer: 0.9 }), looseBy("organ", { vel: 0.9, softer: 0.9 }));
export const FILL_BELL: readonly Hit[] = looseBy("bell", { vel: 1, softer: 0.85 });
export const FILL_ORGAN: readonly Note[] = looseBy("organ", { vel: 1, softer: 0.88 }).flatMap((hit, index, all) => {
  const next = all[index + 1];
  const free = next === undefined || next.step < hit.step || next.step - hit.step > 8 ? 5 : next.step - hit.step;
  return [52, 59, 64, 71].map((midi) => ({ step: hit.step, len: Math.min(2.6, free) * 0.8, midi, vel: hit.vel, tag: "loosen" }));
});

export const DRUMS = {
  kick: firstBeat(
    hushed(
      closed(
        byTime(
          rows(same("X.........X.....", 16), THEME, 0.9),
          ...EARLY.map((from) => rows(KICK_ONE, from)),
          rows(["X...............", "................", "X...............", "................", "X...............", "................"], HOLLOW),
          ...LATE.map((from) => rows(KICK_TWO, from)),
          until(rows([...KICK_ONE, ...KICK_ONE], SUBTRACT + 2), 164),
        ),
      ),
    ),
  ),
  snare: closed(
    byTime(
      rows([...SNARES, ...SNARES], THEME, 0.92),
      ...EARLY.map((from) => rows(SNARES, from)),
      rows(same("....X.......X...", 6), HOLLOW, 0.8),
      ...LATE.map((from) => rows(SNARES, from)),
      until(rows([...SNARES, ...SNARES], SUBTRACT + 2), 168),
    ),
  ),
  ghost: hushed(
    closed(
      byTime(
        rows(GHOST_ONE, THEME + 8, 0.8),
        ...EARLY.map((from) => rows(GHOST_ONE, from)),
        ...LATE.map((from) => rows(GHOST_TWO, from)),
        until(rows([...GHOST_ONE, ...GHOST_ONE], SUBTRACT + 2), 166),
      ),
    ),
  ),
  hat: hushed(
    closed(
      byTime(
        rows(STEADY, THEME + 8, 0.8),
        ...EARLY.slice(0, 2).map((from) => rows(STEADY, from)),
        ...EARLY.slice(2).map((from) => rows(BUSY, from)),
        rows(STEADY.slice(0, 6), HOLLOW, 0.8),
        ...LATE.map((from) => rows(BUSY, from)),
        until(rows([...STEADY, ...STEADY, ...STEADY], SUBTRACT + 2), 172),
      ),
    ),
  ),
  open: hushed(
    closed(
      byTime(
        ...EARLY.map((from) => rows(["..x.......x.....", "..x.......x...x."].flatMap((pattern) => [pattern, pattern, pattern, pattern]), from)),
        ...LATE.map((from) => rows(same("..x...x...x...x.", 8), from, 0.9)),
      ),
    ),
  ),
  ride: hushed(closed(byTime(...LATE.slice(0, 4).map((from) => rows(same("..8...8...8...8.", 8), from)), ...LATE.slice(4).map((from) => rows(same("8.6.8.6.8.6.8.6.", 8), from))))),
  crash: [
    ...HEADS.flatMap((head): Hit[] => [
      { step: at(head), vel: 0.9 },
      { step: at(head, 4), vel: 1 },
    ]),
    ...[DROP1 + 8, DROP1 + 24, DROP2 + 8, DROP2 + 24, DROP2 + 40, SUBTRACT].map((from): Hit => ({ step: at(from), vel: 0.85 })),
  ].toSorted((first, second) => first.step - second.step),
} as const;

const inOrder = (points: ReadonlyArray<readonly [number, number, number?]>): Shade => points.toSorted((first, second) => first[0] - second[0]);

const jump = (step: number, before: number, after: number): Array<readonly [number, number]> => [
  [step, before],
  [step, after],
];

const exposures = (usual: number, shown: number, fromBar: number, toBar: number): Array<readonly [number, number]> =>
  EXPOSED.filter(([from]) => from >= at(fromBar) && from < at(toBar)).flatMap(([from, to]) => [...jump(from, usual, shown), ...jump(to, shown, usual)]);

const holes = (before: number, usual: number, shown: number, bar: number): Array<readonly [number, number]> => [
  ...jump(at(bar), before, usual),
  ...jump(at(bar, 1.5), usual, shown),
  ...jump(at(bar, 4), shown, usual),
];

const RUBBING = 6;

const listening = (usual: (step: number) => number, deeper = 0): Array<readonly [number, number]> =>
  QUOTES.flatMap(({ track, step, notes }, index): Array<readonly [number, number]> => {
    const end = notes.at(-1)!.step + notes.at(-1)!.len;
    const depth = track === RUBBING ? 6 + deeper : 6;
    const enter: Array<readonly [number, number]> = track === RUBBING ? [[step, usual(step) - depth]] : jump(step, usual(step), usual(step) - depth);
    const leave: Array<readonly [number, number]> = QUOTES[index + 1]?.track === RUBBING ? [] : [[end + 4, usual(end + 4)]];
    return [...enter, [end, usual(end) - depth], ...leave];
  });

export const RING_LUFS: Shade = inOrder([
  [0, -16],
  [at(8), -19],
  ...jump(at(THEME), -19, -23),
  ...holes(-23, -19, -27, DROP1),
  ...holes(-19, -19, -27, DROP1 + 16),
  ...exposures(-19, -21, DROP1, HOLLOW),
  ...jump(at(HOLLOW), -19, -14),
  [at(HOLLOW + 6), -15],
  ...jump(at(BREAK), -14, -24),
  [at(GATHER), -23],
  [at(DROP2), -15],
  ...holes(-15, -19, -27, DROP2),
  ...holes(-19, -19, -27, DROP2 + 16),
  ...holes(-19, -19, -27, DROP2 + 32),
  ...exposures(-19, -21, DROP2, SUBTRACT),
  ...jump(at(SUBTRACT), -19, -14),
  ...jump(at(SUBTRACT + 2), -15, -22),
  ...listening((step) => -22 + (step - at(SUBTRACT + 2)) / (at(CONVERGE) - at(SUBTRACT + 2)), 18),
  [at(CONVERGE), -21],
  ...jump(at(CHORD), -20, -23),
  [at(CHORD + 5), -25],
  [at(EARTH_BAR), -29.5],
  [at(EARTH_BAR + 2), -29],
  [at(EARTH_BAR + 6), -27],
  [at(BARS - 3), -28],
  [END, -31],
]);

export const TONES_LEVEL: Shade = [
  [0, 0],
  ...listening(() => 0),
  [at(CHORD), 0],
  [at(CHORD + 1), -2],
  [at(CHORD + 6), -5],
];

export const DRUM_LEVEL: Shade = [
  [0, 0],
  ...jump(at(SUBTRACT + 2), 0, -4),
  [at(164), -5],
  [at(172), -8],
];

export const RING_BRIGHT: Shade = [
  [0, 0.7],
  [at(3), 0.15, 2],
  [at(8), 0.3],
  ...jump(at(THEME), 0.4, 0.25),
  ...jump(at(DROP1), 0.35, 0.4),
  ...exposures(0.4, 0.5, DROP1, HOLLOW),
  ...jump(at(HOLLOW), 0.4, 0.6),
  ...jump(at(BREAK), 0.5, 0.15),
  [at(GATHER), 0.15],
  ...jump(at(DROP2), 1, 0.5),
  ...exposures(0.5, 0.6, DROP2, SUBTRACT),
  ...jump(at(SUBTRACT), 0.5, 1),
  ...jump(at(SUBTRACT + 2), 0.8, 0.4),
  [at(CONVERGE), 0.35],
  [at(CHORD), 0.18],
  [at(EARTH_BAR), 0.05],
  [END, 0],
];

export const RING_DRIVE: Shade = [
  [0, 4],
  ...exposures(4, 6, DROP1, HOLLOW),
  ...jump(at(HOLLOW), 4, 9),
  ...jump(at(BREAK), 8, 2),
  ...jump(at(DROP2), 6, 5),
  ...exposures(5, 6, DROP2, SUBTRACT),
  ...jump(at(SUBTRACT), 5, 15),
  ...jump(at(SUBTRACT + 2), 12, 4),
  [at(CHORD), 1],
  [END, 0],
];
