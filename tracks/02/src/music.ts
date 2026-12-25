import { ask, at, byTime, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { BAR, everyBar, holed, isUnravelled, MELTS } from "./plan.ts";

type Written = ReadonlyArray<readonly [bar: number, pattern: string]>;

const line = (written: Written, options: { gate?: number; vel?: number; tag?: string } = {}): Note[] =>
  written.flatMap(([bar, pattern]) => notes(pattern, { bar, ...options }));

const each = (from: number, to: number, patterns: readonly string[]): Written =>
  everyBar(from, to).map((bar, index) => [bar, patterns[index % patterns.length]!] as const);

const evenBars = (from: number, to: number): number[] => everyBar(from, to).filter((bar) => (bar - from) % 2 === 0);
const oddBars = (from: number, to: number): number[] => everyBar(from, to).filter((bar) => (bar - from) % 2 === 1);

export const RIFF = {
  ask: "B4! - - B4 - - ~F#5! - - D5 - - C#5 - A4 -",
  feel: "B4! - - B4 - - ~F#5! - - E5 - - D5 - C#5 -",
  rest: "B4! - - B4 - - A4 - - F#5! - - E5 - D5 -",
  rise: "B4! - - B4 - - ~F#5! - - A5! - - F#5 - E5 -",
  open: "B4! - - B4 - - ~F#5! - - - - - - - - -",
} as const;

const VERSE = [RIFF.ask, RIFF.feel, RIFF.ask, RIFF.rest];
const LAST_VERSE = [RIFF.ask, RIFF.feel, RIFF.ask, RIFF.rise];

const calls = (from: number, to: number): Written => evenBars(from, to).map((bar, index) => [bar, VERSE[index % 4]!] as const);
const sings = (from: number, to: number, verse: readonly string[]): Written =>
  each(from, to, verse).filter(([bar]) => !isUnravelled(bar));

const slowRiff = (bar: number, pattern: string): Note[] => notes(pattern, { bar, res: 2 });

const swaying = (list: readonly Note[], shortest: number): Note[] =>
  list.map((note) => (note.len >= shortest ? { ...note, tag: "settle" } : note));

export const lead = holed(
  byTime(
    line(each(BAR.build1, 32, VERSE), { gate: 0.94 }),
    line(each(32, 35, [RIFF.ask]), { gate: 0.94 }),
    line(calls(BAR.drop1a, BAR.drop1b), { gate: 0.94 }),
    line(sings(BAR.drop1b, 66, VERSE), { gate: 0.94 }),
    line(calls(BAR.drop2a, BAR.drop2b), { gate: 0.94, vel: 0.34 }),
    line(sings(BAR.drop2b, BAR.half, VERSE), { gate: 0.94 }),
    swaying([...slowRiff(140, RIFF.ask), ...slowRiff(142, RIFF.feel), ...slowRiff(144, RIFF.ask)], 5),
    line(sings(BAR.last, BAR.outro, LAST_VERSE), { gate: 0.94 }),
  ),
);

export const buried = byTime(
  line(each(BAR.intro, 19, VERSE), { gate: 0.94 }),
  line(each(BAR.outro, 164, VERSE), { gate: 0.94 }),
);

const COUNTER = ["B5", "C#6", "D6", "E6"];
const COUNTER_UP = ["B5", "C#6", "D6", "F#6"];
const sustained = (name: string): string => [name, ...Array.from({ length: name === "D6" ? 10 : 14 }, () => "-")].join(" ");
const COUNTERS = [...COUNTER, ...COUNTER_UP].map(sustained);

export const counter = holed(swaying(line([...each(132, BAR.half, COUNTERS), ...each(BAR.last, BAR.outro, COUNTERS)]), 5));

const heldNote = (bar: number, bars: number, name: string): Note[] =>
  notes([name, ...Array.from({ length: bars * 16 - 1 }, () => "-")].join(" "), { bar, gate: 0.985, vel: 0.95, tag: "settle" });

export const violins = byTime(
  heldNote(80, 2, "F#5"),
  heldNote(82, 2, "E5"),
  heldNote(84, 2, "A5"),
  heldNote(86, 2, "B5"),
  heldNote(88, 1, "C#6"),
  heldNote(89, 1, "D6"),
  heldNote(92, 2, "F#5"),
  heldNote(94, 2, "A5"),
  heldNote(96, 2, "B5"),
  heldNote(98, 2, "D6"),
  heldNote(100, 2, "C#6"),
  heldNote(102, 2, "E6"),
  heldNote(104, 3, "F#6"),
);

export const keys = byTime(
  ...[RIFF.ask, RIFF.feel, RIFF.ask, RIFF.rest, RIFF.ask, RIFF.feel, RIFF.ask, RIFF.rest, RIFF.open].map((pattern, index) =>
    slowRiff(72 + index * 2, pattern),
  ),
).map((note) => ({ ...note, vel: note.vel * 0.85 }));

const QUESTIONS = [ask(at(19), 78, { unit: 1 }), ask(at(90), 78, { unit: 2 }), ask(at(168), 66, { unit: 2, vel: 0.75 })] as const;
export const asks = QUESTIONS.map(({ notes: list }) => list);
export const askStrokes: Hit[] = QUESTIONS.map(({ stroke }) => stroke);

type Chord = { root: string; tones: string };
const B: Chord = { root: "B1", tones: "B3+F#4+C#5" };
const A: Chord = { root: "A1", tones: "A3+E4+B4" };
const E: Chord = { root: "E1", tones: "E3+B3+F#4" };
const G: Chord = { root: "G1", tones: "G3+E4+A4" };
const F: Chord = { root: "F#1", tones: "F#3+E4+B4" };

export const chordOf = (bar: number): Chord => {
  if (bar < BAR.drop1a) return [E, G, A, F][Math.floor((bar - BAR.build1) / 4)] ?? E;
  if (bar < BAR.drop1b) return B;
  if (bar < BAR.break) return [A, A, B, B, G, G, F, F][(bar - BAR.drop1b) % 8]!;
  if (bar < 90) return [B, E, A, F][Math.floor((bar - 72) / 2) % 4]!;
  if (bar < BAR.build2) return F;
  if (bar < BAR.drop2a) return [B, G, A, F][Math.floor((bar - BAR.build2) / 4)]!;
  if (bar < BAR.drop2b) return B;
  if (bar >= BAR.half && bar < BAR.last) return [G, A, B, F][Math.floor((bar - BAR.half) / 2)]!;
  return [G, A, B, F][(bar - BAR.drop2b) % 4]!;
};

const HOME = [B, F, A] as const;
const LIFT = [G, A, B] as const;
const FALL = [B, A, F] as const;

const movesOf = (bar: number): readonly [Chord, Chord, Chord] => {
  if (bar < BAR.drop2a) return HOME;
  if (bar === 122) return FALL;
  return (bar - BAR.drop2a) % 4 === 0 ? HOME : LIFT;
};

const walk = (bar: number, pattern: string): string =>
  pattern
    .split(" ")
    .map((token) => {
      const chord = movesOf(bar)[Number(token[0]) - 1];
      return chord === undefined ? token : chord.root + token.slice(1);
    })
    .join(" ");

const lastSettles = (list: readonly Note[]): Note[] =>
  list.map((note, index) => (index === list.length - 1 ? { ...note, tag: "settle" } : note));

export const ANSWER = {
  full: "B1! - . A1 - . F#1! - . B1 - . G1 - E1 -",
  hold: "B1! - . A1 - . F#1! - - - - - - - - .",
  jump: "B1! - . A1 - . F#1! - . B2 - . G1 - A1 -",
  rush: "B1! - . B1 . B1 A1 - . F#1! - . G1 G1 E1 -",
} as const;

const ANSWERED: Written = [
  [37, ANSWER.full],
  [39, ANSWER.hold],
  [41, ANSWER.jump],
  [45, ANSWER.rush],
  [47, ANSWER.hold],
  [49, ANSWER.jump],
];

const answers = ANSWERED.flatMap(([bar, pattern]) => {
  const list = notes(pattern, { bar, gate: 0.96, tag: "answer" });
  return pattern === ANSWER.hold ? lastSettles(list) : list;
});

const RISEN = {
  sixteenths: ". . . . . . F#1! - - - - . G1 - A1 -",
  dotted: ". . . . . . . . . B1! - - - - - .",
} as const;

export const RAVELS = oddBars(BAR.drop2a, 122)
  .filter((bar) => !isUnravelled(bar))
  .map((bar) => ({ bar, dotted: (bar - BAR.drop2a) % 8 === 3 }));

const risen = RAVELS.flatMap(({ bar, dotted }) =>
  notes(dotted ? RISEN.dotted : RISEN.sixteenths, { bar, gate: 0.96, tag: "risen" }).map((note, index) =>
    index === 0 ? { ...note, tag: "settle" } : note,
  ),
);

const DRIVES = ["R! - . R - . R! - . R - . H - R -", "R! - . R - . R! - . H - . R - R -"];
const GALLOPS = ["R! - . R - R R! - . R - R H - R -", "R! - . R - R R! - . H - R R - H -"];
const LANDS = "R! - . R - . R! - . R! - - - - - .";

const drive = (bar: number, pattern: string): Note[] => {
  const { root } = chordOf(bar);
  const lands = (bar - BAR.drop1b) % 4 === 3;
  const list = notes((lands ? LANDS : pattern).replaceAll("R", root).replaceAll("H", root.replace("1", "2")), {
    bar,
    gate: 0.96,
    tag: bar < BAR.break ? "drive" : "gallop",
  });
  return lands ? lastSettles(list) : list;
};

const driven = [
  ...everyBar(BAR.drop1b, 66)
    .filter((bar) => !isUnravelled(bar))
    .flatMap((bar) => drive(bar, DRIVES[bar % 2]!)),
  ...[...everyBar(BAR.drop2b, BAR.half), ...everyBar(BAR.last, BAR.outro)]
    .filter((bar) => !isUnravelled(bar))
    .flatMap((bar) => drive(bar, GALLOPS[bar % 2]!)),
];

const touches = [
  ...evenBars(BAR.drop1a, BAR.drop1b).flatMap((bar) => notes(walk(bar, "1 - . . . . . . . . 2 - . . . ."), { bar, vel: 0.62, tag: "touch" })),
  ...evenBars(BAR.drop2a, BAR.drop2b).flatMap((bar) => notes(walk(bar, "1 - . . . . 2 - . . . . 3 - . ."), { bar, vel: 0.62, tag: "touch" })),
];

export const bass = holed(byTime(answers, risen, driven, touches));

const under = (list: readonly Note[]): Note[] => list.map((note) => ({ ...note, midi: note.midi > 40 ? note.midi - 12 : note.midi }));

export const sub = holed(
  byTime(
    [...evenBars(BAR.drop1a, BAR.drop1b), ...evenBars(BAR.drop2a, BAR.drop2b)].flatMap((bar) =>
      notes(walk(bar, "1! - - - - - 2! - - - - . 3 - - ."), { bar }),
    ),
    under(answers),
    under(risen),
    under(driven),
    MELTS.map(({ from, hold, midi }) => ({ step: from, len: hold + 0.5, midi, vel: 1, tag: "unravel" })),
    everyBar(BAR.outro, 160).flatMap((bar) => notes("B1 - - - - - F#1 - - - - . A1 - - .", { bar, vel: 0.62 })),
  ),
);

const sayings = byTime(lead, keys, violins, counter).filter(({ midi }) => midi % 12 === 2);

const handOver = (tones: readonly Note[]): Note[] =>
  tones.flatMap((tone) => {
    if (tone.midi % 12 !== 1) return [tone];
    const said = sayings.find((third) => third.step < tone.step + tone.len && third.step + third.len > tone.step);
    if (said === undefined) return [tone];
    const len = said.step - tone.step;
    return len >= 1 ? [{ ...tone, len }] : [];
  });

const stab = (step: number, chord: Chord): Note[] =>
  notes(chord.tones + " -", { vel: 0.9, tag: "stab" }).map((note) => ({ ...note, step: note.step + step }));

export const stabs = holed(
  handOver(
    byTime(
      evenBars(BAR.drop1a, BAR.drop1b).flatMap((bar) => [...stab(at(bar), B), ...stab(at(bar, 10), F)]),
      everyBar(BAR.drop1b, 66)
        .filter((bar) => !isUnravelled(bar))
        .flatMap((bar) => [0, 3, 6, 9, 12].flatMap((step) => stab(at(bar, step), chordOf(bar)))),
      evenBars(BAR.drop2a, BAR.drop2b).flatMap((bar) => movesOf(bar).flatMap((chord, index) => stab(at(bar, index * 6), chord))),
    ),
  ),
);

const spread = (tones: string, bar: number, bars: number, tag: string): Note[] =>
  notes([tones, ...Array.from({ length: bars * 16 - 1 }, () => "-")].join(" "), { bar, gate: 0.985, vel: 0.9, tag });

const padAt = (bar: number, bars: number): Note[] => spread(chordOf(bar).tones, bar, bars, "pad");

export const pads = holed(
  handOver(
    byTime(
      evenBars(BAR.build1, 34).flatMap((bar) => padAt(bar, 2)),
      padAt(34, 1),
      everyBar(BAR.drop2b, BAR.half).flatMap((bar) => padAt(bar, 1)),
      evenBars(BAR.half, 146).flatMap((bar) => padAt(bar, 2)),
      everyBar(BAR.last, BAR.outro).flatMap((bar) => padAt(bar, 1)),
    ),
  ),
);

export const strings = handOver(
  byTime(
    evenBars(BAR.break, 72).flatMap((bar) => spread("F#3+C#4", bar, 2, "pedal")),
    evenBars(BAR.break, BAR.build2).flatMap((bar) => spread("F#2", bar, 2, "pedal")),
    evenBars(72, BAR.build2).flatMap((bar) => padAt(bar, 2)),
    everyBar(BAR.build2, 107).flatMap((bar) => padAt(bar, 1)),
  ),
);
