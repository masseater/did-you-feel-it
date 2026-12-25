import { ask, at, byTime, type Hit, type Note } from "../../../common/src/index.ts";
import { passNamed, PASSES, type Pass } from "./plan.ts";
import { holeAt, stopped, sustained } from "./stops.ts";

export const ROW = [0, 3, 7, 10, 5, 8, 2, 5] as const;

const A1 = passNamed("A1");
const B1 = passNamed("B1");
const A2 = passNamed("A2");
const B2 = passNamed("B2");
const A3 = passNamed("A3");
const B3 = passNamed("B3");
const A4 = passNamed("A4");

export const pairAt = (pass: Pass, turn: number): number => (pass.backward ? 3 - (turn % 4) : turn % 4);
const rootOf = (pair: number): number => ROW[pair * 2]!;
const thirdOf = (pair: number): number => ROW[pair * 2 + 1]!;

export type Sung = Note & { place: number };
export const panOf = (position: number, reach = 1): number => ((position / 7) * 2 - 1) * reach;

const ROUND = [0, 1, 2, 3] as const;
const LONG = [20, 20, 20, 20, 14, 14, 14] as const;
const PAIR_END = 26;

export const statement = (pass: Pass, fromBar: number, bars = 8, vel = 0.9): Sung[] =>
  [0, 1, 2, 3]
    .filter((turn) => turn * 2 < bars)
    .flatMap((turn): Sung[] => {
      const start = at(fromBar + turn * 2);
      const pair = pairAt(pass, turn);
      const long = LONG[pass.index]!;
      const root = { midi: pass.tonic + rootOf(pair), place: pair * 2 };
      const third = { midi: pass.tonic + thirdOf(pair), place: pair * 2 + 1 };
      if (pass.backward) {
        return [
          { step: start + PAIR_END - long, len: long, vel, ...third, tag: "third" },
          { step: start + PAIR_END, len: 6, vel: vel * 0.95, ...root, tag: "root" },
        ];
      }
      const hole = holeAt(start + 6);
      const from = hole === undefined ? start + 6 : at(hole.bar, hole.until);
      return [
        { step: start, len: 6, vel: vel * 0.95, ...root, tag: "root" },
        { step: from, len: start + 6 + long - from, vel, ...third, tag: "settle" },
      ];
    });

type Wave = { span: number; from?: number; turnAt?: number; vel: number; turns?: readonly number[]; under?: true };
const waves = (fromBar: number, { span, from = 0, turnAt = span, vel, turns = ROUND, under }: Wave): Sung[] =>
  turns.flatMap((turn, index): Sung[] => {
    const start = at(fromBar) + index * span;
    const pair = pairAt(B3, turn);
    const root = { midi: B3.tonic + 12 + rootOf(pair), place: pair * 2 };
    const third = { midi: B3.tonic + 12 + thirdOf(pair), place: pair * 2 + 1 };
    return [
      { step: start + from, len: turnAt - from, vel, ...third, tag: "third" },
      ...(turnAt < span ? [{ step: start + turnAt, len: span - turnAt, vel, ...root, tag: "root" }] : []),
      ...(under === undefined ? [] : [{ step: start + from, len: span - from, vel: vel * 0.88, midi: root.midi, place: 6 - root.place, tag: "under" }]),
    ];
  });

export const hornNotes: Sung[] = stopped(
  byTime(
    statement(A1, A1.bar),
    statement(A1, A1.bar + 16, 8, 1),
    statement(B1, B1.bar),
    statement(B1, B1.bar + 8),
    statement(A2, A2.bar),
    statement(A2, A2.bar + 8),
    statement(A2, A2.bar + 16),
    statement(B2, B2.bar, 6),
    statement(B2, B2.bar + 8, 6),
    statement(A3, A3.bar),
    statement(A3, A3.bar + 8),
    statement(A3, A3.bar + 16, 8, 1),
    waves(B3.bar, { span: 32, from: 4, turnAt: 20, vel: 0.92, under: true }),
    waves(B3.bar + 8, { span: 16, turnAt: 12, vel: 0.95, under: true }),
    waves(B3.bar + 12, { span: 8, turnAt: 5, vel: 1.14 }),
    waves(B3.bar + 14, { span: 4, vel: 1.1, under: true }),
    waves(B3.bar + 15, { span: 16, turnAt: 12, vel: 0.95, turns: [3], under: true }),
    statement(A4, A4.bar),
    statement(A4, A4.bar + 8),
    statement(A4, A4.bar + 16, 4),
  ),
);

const SWELL_BARS = [20, 100, 164] as const;
export const swellNotes: Note[] = SWELL_BARS.map((bar): Note => ({ step: at(bar), len: 54, midi: 62, vel: bar === 164 ? 0.72 : 0.9, tag: "swell" }));

type Shapes = ReadonlyArray<readonly number[]>;
const OPEN: Shapes = [[0, 7, 12], [2, 7, 14], [0, 5, 12], [2, 9, 14]];
const WIDE: Shapes = [[0, 7, 12, 14], [2, 7, 9, 14], [0, 5, 7, 12], [2, 9, 14, 16]];

const near = (tonic: number, low: number): number => {
  let base = tonic;
  while (base >= low + 12) base -= 12;
  while (base < low) base += 12;
  return base;
};

const chords = (
  pass: Pass,
  fromBar: number,
  turns: readonly number[],
  shapes: Shapes,
  options: { low: number; vel: number; len?: number; bars?: number },
): Note[] =>
  turns.flatMap((turn, index) => {
    const bars = options.bars ?? 2;
    const pair = pairAt(pass, turn);
    const base = near(pass.tonic, options.low);
    return shapes[pair]!.map(
      (semitone): Note => ({
        step: at(fromBar + index * bars),
        len: options.len ?? bars * 16 - 1,
        midi: base + semitone,
        vel: options.vel,
        tag: "pair" + String(pair),
      }),
    );
  });

const TWICE = [...ROUND, ...ROUND] as const;

const padChords: Note[] = sustained(
  byTime(
    chords(A1, 4, [0, 1], WIDE, { low: 50, vel: 0.42 }),
    chords(A1, 8, ROUND, WIDE, { low: 50, vel: 0.55 }),
    chords(A1, 17, [0], WIDE, { low: 50, vel: 0.4, len: 15 }),
    chords(A1, 18, [1, 1, 1], WIDE, { low: 50, vel: 0.75 }),
    chords(A1, A1.bar, ROUND, OPEN, { low: 50, vel: 0.62 }),
    chords(A1, A1.bar + 8, ROUND, WIDE, { low: 50, vel: 0.4 }),
    chords(A1, A1.bar + 16, ROUND, OPEN, { low: 50, vel: 0.78 }),
    chords(B1, B1.bar, TWICE, OPEN, { low: 50, vel: 0.78 }),
    chords(A2, A2.bar, [...TWICE, ...ROUND], OPEN, { low: 46, vel: 0.9 }),
    chords(B2, B2.bar, [0, 1, 2], OPEN, { low: 50, vel: 0.66 }),
    chords(B2, B2.bar + 6, [3], WIDE, { low: 50, vel: 0.66 }),
    chords(B2, B2.bar + 8, [0, 1, 2], OPEN, { low: 50, vel: 0.9 }),
    chords(A3, B2.bar + 14, [1], WIDE, { low: 50, vel: 0.8 }),
    chords(A3, A3.bar, [...TWICE, ...ROUND], OPEN, { low: 55, vel: 0.8 }),
    chords(B3, B3.bar, ROUND, OPEN, { low: 52, vel: 0.45 }),
    chords(B3, B3.bar + 8, ROUND, OPEN, { low: 52, vel: 0.48, bars: 1 }),
    chords(A4, A4.bar, [...TWICE, 0, 1], OPEN, { low: 55, vel: 0.78 }),
  ),
);

const ninthsOf = (pass: Pass, fromBar: number, turns: readonly number[], vel: number, bars = 2): Note[] =>
  turns.map((turn, index) => {
    const lift = pass.tonic < 55 ? 12 : 0;
    return { step: at(fromBar + index * bars), len: bars * 16 - 1, midi: pass.tonic + lift + rootOf(pairAt(pass, turn)) + 14, vel, tag: "ninth" };
  });

const ninths: Note[] = sustained(
  byTime(
    ninthsOf(A1, 4, [0, 1, ...ROUND], 0.45),
    ninthsOf(A1, 18, [1, 1, 1], 0.7),
    ninthsOf(A1, A1.bar, ROUND, 0.6),
    ninthsOf(A1, A1.bar + 16, ROUND, 0.7),
    ninthsOf(B1, B1.bar, TWICE, 0.7),
    ninthsOf(A2, A2.bar, [...TWICE, ...ROUND], 0.9),
    ninthsOf(B2, B2.bar, ROUND, 0.75),
    ninthsOf(B2, B2.bar + 8, [0, 1, 2], 1),
    ninthsOf(A3, A3.bar + 16, ROUND, 0.6),
    ninthsOf(B3, B3.bar, ROUND, 0.38),
    ninthsOf(B3, B3.bar + 8, ROUND, 0.38, 1),
    ninthsOf(A4, A4.bar, [...TWICE, 0, 1], 0.9),
  ),
);

const WAVES = [
  [0, 7, 12, 14, 19, 14, 12, 7],
  [0, 7, 14, 12, 19, 12, 14, 7],
] as const;

const arpeggio = (pass: Pass, fromBar: number, bars: number, vel: number, turn = 0, barsPerPair = 2): Sung[] =>
  Array.from({ length: bars }, (_, index) => {
    const lift = pass.tonic < 57 ? 12 : 0;
    return WAVES[index % 2]!.map((semitone, order): Sung => {
      const place = pass.backward ? 7 - order : order;
      const pair = pairAt(pass, turn + Math.floor((index + order / 8) / barsPerPair));
      return {
        step: at(fromBar + index, order * 2),
        len: 1.8,
        midi: pass.tonic + lift + rootOf(pair) + semitone,
        vel: vel * (order % 3 === 0 ? 1 : 0.76),
        tag: "place" + String(place),
        place,
      };
    });
  }).flat();

export const chimeNotes: Sung[] = stopped(
  byTime(
    arpeggio(A1, 4, 4, 0.55),
    arpeggio(A1, 8, 8, 0.66),
    arpeggio(A1, A1.bar + 2, 6, 0.55, 1),
    arpeggio(A1, A1.bar + 16, 7, 0.72),
    arpeggio(B1, B1.bar + 8, 7, 0.68),
    arpeggio(A2, A2.bar + 2, 20, 0.78, 1),
    arpeggio(B2, B2.bar + 2, 4, 0.78, 1),
    arpeggio(B2, B2.bar + 8, 6, 0.8),
    arpeggio(A3, A3.bar + 8, 7, 0.72),
    arpeggio(B3, B3.bar + 2, 6, 0.76, 1),
    arpeggio(B3, B3.bar + 8, 4, 0.78, 0, 1),
    arpeggio(B3, B3.bar + 12, 2, 0.84, 0, 0.5),
    arpeggio(B3, B3.bar + 14, 1, 0.88, 0, 0.25),
    arpeggio(A4, A4.bar + 8, 12, 0.78),
  ),
);

export const QUESTIONS = [
  { bar: 2, top: 74, unit: 1, rmsDb: -18 },
  { bar: B2.bar + 6, top: 77, unit: 1, rmsDb: -15 },
  { bar: 171, top: 74, unit: 2, rmsDb: -16 },
] as const;

export const questions = QUESTIONS.map(({ bar, top, unit, rmsDb }) => ({ unit, rmsDb, ...ask(at(bar), top, { unit, hold: 4 }) }));
export const askNotes: Note[] = questions.flatMap(({ notes }) => notes);
export const askStrokes: Hit[] = questions.map(({ stroke }) => stroke);

export type Way = "long" | "back" | "riff" | "roll" | "soft";
export type Low = Note & { way: Way };
type Cell = readonly [step: number, len: number, midi: number, vel?: number, end?: "rest"];
type Bars = ReadonlyArray<readonly Cell[]>;

const lower = (fromBar: number, rows: Bars, way: Way, vel = 1): Low[] =>
  rows.flatMap((row, index) =>
    row.map(([step, len, midi, weight, end]): Low => ({
      step: at(fromBar + index, step),
      len,
      midi,
      vel: vel * (weight ?? 1),
      way,
      ...(end === undefined ? {} : { tag: "settle" }),
    })),
  );

const THEME: Bars = [
  [[0, 1.4, 31], [6, 3, 31], [10, 3.5, 31, 0.92]],
  [[0, 7.5, 31], [10, 3.5, 36, 0.92]],
  [[0, 7.5, 38], [10, 3.5, 38, 0.92]],
  [[0, 7.5, 38], [10, 3.5, 34, 0.92]],
  [[0, 7.5, 36], [10, 3.5, 36, 0.92]],
  [[0, 7.5, 36], [10, 3.5, 34, 0.92]],
  [[0, 7.5, 33], [10, 3.5, 33, 0.92]],
  [[0, 13, 33, 1, "rest"]],
];

const RIFF: Bars = [
  [[0, 4.5, 31], [6, 3, 34, 0.95], [10, 3.5, 31, 0.95]],
  [[0, 4.5, 31], [6, 3, 38, 0.95], [10, 3.5, 36, 0.95]],
  [[0, 4.5, 38], [6, 3, 41, 0.95], [10, 3.5, 38, 0.95]],
  [[0, 4.5, 38], [6, 3, 33, 0.95], [10, 3.5, 34, 0.95]],
  [[0, 4.5, 36], [6, 3, 39, 0.95], [10, 3.5, 36, 0.95]],
  [[0, 4.5, 36], [6, 3, 31, 0.95], [10, 3.5, 34, 0.95]],
  [[0, 4.5, 33], [6, 3, 36, 0.95], [10, 3.5, 33, 0.95]],
  [[0, 4.5, 40, 0.95], [6, 8.5, 33, 1, "rest"]],
];

const RETURN_STARTS: Bars = [
  [[0, 6, 30]],
  [[0, 4, 30]],
  [[0, 6, 33]],
  [[0, 4, 33]],
  [[0, 6, 35]],
  [[0, 4, 35]],
  [[0, 6, 28]],
  [[0, 13, 28, 1, "rest"]],
];
const RETURN: Bars = [
  [[8, 5.7, 30]],
  [[6, 7.7, 37]],
  [[8, 5.7, 33]],
  [[6, 7.7, 40]],
  [[8, 5.7, 35]],
  [[6, 7.7, 30]],
  [[8, 5.7, 35]],
  [],
];

const ROLLER: Bars = [
  [[0, 5, 37], [6, 1.6, 37, 0.85], [8, 1.6, 32, 0.85], [10, 3.5, 40, 0.92]],
  [[0, 5, 37], [6, 3.2, 35, 0.9], [10, 3.5, 32, 0.92]],
  [[0, 5, 32], [6, 1.6, 32, 0.85], [8, 1.6, 39, 0.85], [10, 3.5, 35, 0.92]],
  [[0, 5, 32], [6, 3.2, 39, 0.9], [10, 3.5, 32, 0.92]],
  [[0, 5, 30], [6, 1.6, 30, 0.85], [8, 1.6, 37, 0.85], [10, 3.5, 33, 0.92]],
  [[0, 5, 30], [6, 3.2, 33, 0.9], [10, 3.5, 37, 0.92]],
  [[0, 5, 39], [6, 1.6, 39, 0.85], [8, 1.6, 34, 0.85], [10, 3.5, 30, 0.92]],
  [[0, 4.5, 34], [6, 8.5, 39, 1, "rest"]],
];

type Four = readonly [number, number, number, number];
const four = ([one, two, three, last]: Four, shape: "plain" | "double"): readonly Cell[] =>
  shape === "plain"
    ? [[0, 2.6, one], [3, 2.6, two, 0.94], [6, 3.6, three, 0.97], [10, 3.6, last, 0.97]]
    : [[0, 1.6, one], [2, 0.9, one, 0.8], [3, 2.6, two, 0.94], [6, 1.6, three, 0.97], [8, 1.6, three, 0.85], [10, 3.6, last, 0.97]];

const running = (rows: readonly Four[], end: readonly [number, number, number], shape: "plain" | "double"): Bars => [
  ...rows.map((row) => four(row, shape)),
  [[0, 2.6, end[0]], [3, 2.6, end[1], 0.94], [6, 8.5, end[2], 1, "rest"]],
];

const RISE: readonly Four[] = [
  [31, 34, 38, 41], [36, 39, 33, 36],
  [38, 41, 33, 36], [31, 34, 28, 31],
  [36, 39, 31, 34], [29, 32, 38, 41],
  [33, 36, 40, 31],
];
const RISE_END = [38, 41, 33] as const;
const HALVING: Bars = [
  [[0, 9, 30]],
  [[0, 3.6, 30]],
  [[0, 13.6, 33]],
  [],
  [[0, 4.6, 35], [6, 3.4, 35, 0.94]],
  [[0, 3.6, 35]],
  [[0, 9, 28]],
  [[0, 12.5, 28, 1, "rest"], [14, 1.7, 31]],
  [[0, 2.6, 30], [3, 3.2, 30, 0.94]],
  [[0, 2.6, 33], [3, 3.2, 33, 0.94]],
  [[0, 2.6, 35], [3, 3.2, 35, 0.94]],
  [[0, 2.6, 28], [3, 3.2, 28, 0.94]],
];
const HALVING_BACK: Bars = [
  [[10, 5.7, 30]],
  [[5, 10.7, 33]],
  [],
  [[0, 15.7, 36]],
  [[10, 5.7, 35]],
  [[5, 10.7, 38]],
  [[10, 5.7, 28]],
  [],
  [[7, 8.7, 33]],
  [[7, 8.7, 36]],
  [[7, 8.7, 38]],
  [[7, 8.7, 31]],
];
const HALVED: Bars = [
  [[0, 3.4, 30], [5, 2.7, 33, 0.95], [8, 3.4, 33], [13, 2.7, 36, 0.95]],
  [[0, 3.4, 35], [5, 2.7, 38, 0.95], [8, 3.4, 28], [13, 2.7, 31, 0.95]],
  [[0, 1.7, 30], [2, 1.7, 33, 0.95], [4, 1.7, 33], [6, 1.7, 36, 0.95], [8, 1.7, 35], [10, 1.7, 38, 0.95], [12, 1.7, 28], [14, 1.7, 31, 0.95]],
];
const LAST: readonly Four[] = [
  [37, 40, 32, 35], [30, 33, 39, 30],
  [32, 35, 39, 30], [37, 40, 34, 37],
  [30, 33, 37, 40], [35, 38, 32, 35],
  [39, 30, 34, 37],
];
const LAST_END = [32, 35, 39] as const;

const held = (fromBar: number, roots: readonly number[], vel: number, options: { len?: number; rests?: boolean } = {}): Low[] =>
  roots.map((midi, index) => ({
    step: at(fromBar + index * 2),
    len: options.len ?? 26,
    midi,
    vel,
    way: "soft",
    ...(options.rests === true ? { tag: "settle" } : {}),
  }));

const firstBars = (rows: Bars): Bars => rows.map((row, index) => (index === 0 ? [row[0]!, [6, 3.6, 38, 0.97], [10, 3.6, 41, 0.97]] : row));

export const bassNotes: Low[] = stopped(
  byTime(
    lower(A1.bar, THEME, "long"),
    lower(A1.bar + 8, RIFF, "riff"),
    lower(A1.bar + 16, THEME, "long"),
    lower(B1.bar, RETURN_STARTS, "long", 0.95),
    lower(B1.bar, RETURN, "back"),
    lower(B1.bar + 8, RETURN_STARTS, "long", 0.95),
    lower(B1.bar + 8, RETURN, "back"),
    lower(A2.bar, ROLLER, "roll", 0.92),
    lower(A2.bar + 8, ROLLER, "roll", 0.95),
    held(A2.bar + 16, [37, 32, 30, 39], 0.75, { rests: true }),
    held(B2.bar, [36, 39, 29, 34], 0.32),
    lower(A3.bar, firstBars(running(RISE, RISE_END, "plain")), "riff"),
    lower(A3.bar + 8, running(RISE, RISE_END, "double"), "riff"),
    lower(A3.bar + 16, running(RISE, RISE_END, "plain"), "riff"),
    lower(B3.bar, HALVING, "long", 0.86),
    lower(B3.bar, HALVING_BACK, "back", 0.86),
    lower(B3.bar + 12, HALVED, "riff", 0.74),
    lower(B3.bar + 15, [[[0, 13, 28, 1, "rest"]]], "long", 0.86),
    lower(A4.bar, running(LAST, LAST_END, "plain"), "riff", 0.97),
    lower(A4.bar + 8, running(LAST, LAST_END, "double"), "riff", 0.97),
    held(A4.bar + 16, [37, 32], 0.62, { rests: true }),
  ),
);

const HAND_BARS = [B3.bar - 1, A4.bar - 1];
export const growlNotes: Low[] = bassNotes.filter((note) => note.way !== "soft" && !HAND_BARS.includes(Math.floor(note.step / 16)));

const LEAD_UP = 36;
const doubled = (fromBar: number, bars: number, vel: number): Note[] =>
  bassNotes
    .filter((note) => note.way === "riff" && note.step >= at(fromBar) && note.step < at(fromBar + bars))
    .map(({ step, len, midi, vel: weight }) => ({ step, len, midi: midi + LEAD_UP, vel: vel * weight, tag: "lead" }));

export const leadNotes: Note[] = byTime(
  doubled(A3.bar, 8, 1),
  doubled(A3.bar + 11, 1, 0.94),
  doubled(A3.bar + 15, 1, 1),
  doubled(A3.bar + 16, 7, 1),
  doubled(B3.bar + 12, 3, 0.66),
);

export type Bowed = Sung & { full: boolean };
const bowed = (pass: Pass, fromBar: number, bars: number, vel: number, full = false): Bowed[] =>
  statement(pass, fromBar, bars, vel).map((note) => ({ ...note, midi: note.midi + 12, full }));

export const bowNotes: Bowed[] = stopped(
  byTime(
    bowed(A3, A3.bar + 8, 8, 0.9),
    bowed(A3, A3.bar + 16, 8, 1, true),
    bowed(A4, A4.bar, 8, 0.8),
  ),
);

const STAB = [0, 7, 12, 14] as const;
const stabs = (pass: Pass, fromBar: number, bars: number, rows: ReadonlyArray<readonly number[]>): Note[] =>
  Array.from({ length: bars }, (_, index) => {
    const pair = pairAt(pass, Math.floor(index / 2));
    const base = near(pass.tonic + rootOf(pair), 60);
    return rows[index % rows.length]!.flatMap((step, order) =>
      STAB.map((semitone): Note => ({
        step: at(fromBar + index, step),
        len: 1.4,
        midi: base + semitone,
        vel: order === 0 ? 0.9 : 0.75,
        tag: "pair" + String(pair),
      })),
    );
  }).flat();

const stabChords: Note[] = stopped(
  byTime(
    stabs(A1, A1.bar + 8, 8, [[3], [8, 11]]),
    stabs(A3, A3.bar + 8, 8, [[3, 13], [8]]),
  ),
);

const rubs = (first: Note, second: Note): boolean => {
  const rest = Math.abs(first.midi - second.midi) % 12;
  return rest > 0.6 && rest < 1.4 && first.step < second.step + second.len && second.step < first.step + first.len;
};

const LET_GO = 4;
const givingWay = (held: readonly Note[]): Note[] =>
  held.flatMap((note) => {
    const rubbed = [...leadNotes, ...bowNotes].filter((sung) => rubs(note, sung)).map((sung) => sung.step);
    if (rubbed.length === 0) return [note];
    const len = Math.min(...rubbed) - LET_GO - note.step;
    return len < LET_GO ? [] : [{ ...note, len }];
  });

export const padNotes: Note[] = givingWay(padChords);
export const glassNotes: Note[] = givingWay(ninths);
export const stabNotes: Note[] = givingWay(stabChords);

export const countNotes: Note[] = PASSES.flatMap((pass) => {
  const midi = near(pass.tonic + rootOf(pairAt(pass, 0)), 84);
  return Array.from({ length: pass.index + 1 }, (_, order): Note => ({
    step: at(pass.bar) + order * 4,
    len: order === pass.index ? 12 : 3.8,
    midi,
    vel: 1,
    tag: "count",
  }));
});

export const passSteps: ReadonlyArray<{ step: number; index: number }> = PASSES.map((pass) => ({ step: at(pass.bar), index: pass.index }));
