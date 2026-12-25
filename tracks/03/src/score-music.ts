import { ask, at, byTime, hits, notes, repeat, shift, within, type Hit, type Note } from "../../../common/src/index.ts";
import { FLARE, FLASHES, QUARTER_TURN, still } from "./plan.ts";
import { questionStrokes } from "./score-bass.ts";

const chord = (step: number, len: number, names: string, vel = 0.8, tag = "settle"): Note[] =>
  notes(names, { vel: vel / 0.8, tag }).map((note) => ({ ...note, step, len }));

const flashAt = (bar: number): number => {
  const found = FLASHES.find((step) => Math.abs(step - at(bar)) < 1);
  if (found === undefined) throw new Error("閃光のない小節です: " + String(bar));
  return found;
};

const pulses = (from: number, to: number, midi: number, vel: number): Note[] =>
  Array.from({ length: to - from }, (_, index) => ({ step: at(from + index), len: 10, midi, vel }));

export const heartbeat: Note[] = still(
  byTime(
    pulses(0, 16, 30, 0.8),
    pulses(29, 32, 30, 0.6),
    pulses(63, 64, 30, 0.8),
    pulses(96, 104, 30, 0.9),
    pulses(104, 109, 28, 0.9),
    pulses(109, 115, 35, 0.95),
    pulses(115, 117, 25, 1),
    pulses(117, 120, 30, 0.45),
    pulses(160, 168, 30, 0.8),
    pulses(188, 197, 30, 0.8),
  ),
);

type Light = { before?: number; main?: number; after?: number };

const lit = (bar: number, light: Light, vel: number): Note[] => {
  const flash = flashAt(bar);
  const out: Note[] = [];
  if (light.before !== undefined) out.push({ step: flash - QUARTER_TURN, len: 20, midi: light.before, vel: vel * 0.7 });
  if (light.main !== undefined) out.push({ step: flash, len: 20, midi: light.main, vel });
  if (light.after !== undefined) out.push({ step: flash + QUARTER_TURN, len: 20, midi: light.after, vel: vel * 0.75 });
  return out;
};

const MOTIF = { before: 61, main: 54, after: 62 } as const;

export const bell: Note[] = still(
  byTime(
    [{ step: at(0, 6), len: 18, midi: 62, vel: 0.6 }],
    lit(4.5, MOTIF, 0.9),
    lit(10, MOTIF, 1),
    lit(15.5, { main: 54 }, 0.8),
    lit(21, MOTIF, 0.7),
    lit(26.5, { before: 61, main: 54 }, 0.8),
    lit(70.5, { before: 61 }, 0.6),
    lit(81.5, { before: 61 }, 0.6),
    lit(92.5, { before: 61 }, 0.6),
    lit(98, { before: 61, main: 54, after: 59 }, 1),
    lit(103.5, { before: 61, main: 54, after: 62 }, 1),
    lit(109, { before: 61, main: 54, after: 59 }, 1),
    lit(114.5, { before: 61, main: 54 }, 1),
    lit(186, { main: 54, after: 62 }, 0.7),
    lit(191.5, MOTIF, 0.9),
  ),
);

const questions = [ask(at(13), 61, { vel: 0.7 }), ask(at(197), 61, { vel: 1 })];
export const question: Note[] = questions.flatMap(({ notes: list }) => list);
export const strokes: Hit[] = byTime(
  questions.map(({ stroke }) => stroke),
  questionStrokes,
);

export const choir: Note[] = still(
  byTime(
    chord(at(1, 10), 24, "F#2+C#3", 0.6),
    chord(at(3, 2), 42, "F#2+C#3+G#3", 0.8),
    chord(at(6), 40, "F#2+F#3+G#3", 0.8),
    chord(at(8, 10), 42, "F#2+C#3+G#3", 0.9),
    chord(at(11, 6), 42, "G#2+F#3+G#3", 0.9),
    chord(at(14, 2), 28, "F#2+C#3+G#3", 1, "a"),
    chord(at(96), 30, "F#2+C#3", 0.9),
    chord(at(98), 86, "F#2+C#3", 0.9),
    chord(at(98), 65, "G#3", 0.9),
    chord(at(103, 8), 86, "E2+B2+F#3", 0.95, "a"),
    chord(at(109), 86, "B2+F#3+C#4", 1),
    chord(at(114, 8), 39, "F#2+C#3+G#3", 1, "a"),
    chord(at(185, 4), 32, "F#2+C#3+G#3", 0.5),
    chord(at(187, 6), 42, "E2+B2+F#3", 0.7),
    chord(at(190, 2), 42, "F#2+C#3+G#3", 0.8),
    chord(at(193), 30, "E2+B2+F#3", 0.8),
    chord(at(195), 18, "F#2+C#3+G#3", 1),
  ),
);

const STILL = ["F#3+G#3+C#4", "G#3+C#4+F#4", "F#3+C#4+G#4", "C#4+F#4+G#4"] as const;

const spread = (from: number, to: number, names: readonly string[], bars = 4): Note[] =>
  Array.from({ length: Math.ceil((to - from) / bars) }, (_, index) =>
    chord(at(from + index * bars), Math.min(bars, to - from - index * bars) * 16 - 1, names[index % names.length]!, 0.8, "veil"),
  ).flat();

const HOLLOW = ["F#3+C#4", "C#4+F#4", "F#3+C#4+F#4", "C#4+F#4"] as const;

const FLARED: ReadonlyArray<readonly [bar: number, bars: number, names: string]> = [
  [120, 3, "F#3+C#4+G#4"],
  [123, 1, "B3+D4+F#4"],
  [124, 2, "F#3+C#4+G#4"],
  [126, 1, "A3+D4+E4"],
  [127, 1, "G#3+C#4+E4"],
  [128, 3, "F#3+C#4+G#4"],
  [131, 1, "B3+D4+F#4"],
  [132, 2, "F#3+C#4+G#4"],
  [136, 4, "F#3+G#3+C#4"],
  [140, 4, "G#3+C#4+F#4"],
  [144, 4, "A3+B3+E4"],
  [148, 4, "G3+A3+D4"],
  [152, 4, "F#3+C#4+G#4"],
  [156, 4, "C#4+F#4+G#4"],
  [168, 2, "F#3+C#4+G#4"],
  [170, 2, "F#3+C#4+F#4"],
  [172, 2, "F#3+C#4+G#4"],
  [174, 1, "A3+B3+E4"],
  [175, 0.5, "A3+D4+E4"],
  [175.5, 0.5, "G#3+C#4+E4"],
  [176, 2, "F#3+G#3+F#4"],
  [178, 2, "F#3+C#4+G#4"],
  [180, 1.8, "F#3+C#4+G#4"],
  [182, 1, "A3+B3+E4"],
];

export const veil: Note[] = still(
  byTime(
    spread(40, 47, STILL),
    spread(48, 62, STILL),
    spread(64, 79, HOLLOW),
    spread(80, 95, HOLLOW),
    ...FLARED.map(([bar, bars, names]) => chord(at(bar), bars * 16 - 1, names, 0.8, "veil")),
  ),
);

export const third: Note[] = still([
  { step: at(102, 2), len: 21, midi: 57, vel: 0.8, tag: "settle" },
  { step: at(117), len: 32, midi: 57, vel: 1, tag: "settle" },
]);

export const lead: Note[] = still(
  byTime(
    lit(169.5, { before: 61, main: 66, after: 59 }, 1).map((note) => ({ ...note, len: 18, tag: "settle" })),
    lit(175, { before: 61, main: 66, after: 62 }, 1).map((note) => ({ ...note, len: 18, tag: "settle" })),
    lit(180.5, { before: 61, main: 66, after: 62 }, 1).map((note) => ({ ...note, len: note.midi === 62 ? 8 : 18, tag: "settle" })),
  ),
);

export const summit: Note[] = still(
  byTime(
    chord(at(168, 4), 28, "C#5"),
    chord(at(170), 32, "F#5"),
    chord(at(172), 32, "G#5"),
    chord(at(174), 16, "E5"),
    chord(at(175), 8, "D5"),
    chord(at(175, 8), 8, "C#5"),
    chord(at(176), 32, "C#5+F#5"),
    chord(at(178), 32, "C#5+G#5"),
    chord(at(180), 32, "G#5+C#6"),
    chord(at(182), 12, "E5+A5"),
  ),
);

const cloud = hits("..6.4..5.36..45.|3.5.4..6..6.35.4", {});

export const sparks: Hit[] = still(
  byTime(
    shift(repeat(hits("..4..3....5..2..", {}), 1, 8), 8),
    shift(repeat(hits("..5.3..4..6..34.", {}), 1, 12), 17),
    shift(repeat(cloud, 2, 15), 32),
    shift(repeat(cloud, 2, 15), 64),
    shift(repeat(hits("..4..3....5..2..|....3..4....2..3", {}), 2, 9), 98),
    shift(repeat(cloud, 2, 22), 121),
    shift(repeat(cloud, 2, 7), 168),
    shift(repeat(hits("..5..4....5..3..", {}), 1, 7), 185),
    shift(repeat(hits("..4.......3.....", {}), 1, 5), 192),
  ),
);

const CREAKS = byTime(
  hits("......4.........", { bar: 100, tag: "groan/a" }),
  hits("..........5.....", { bar: 102, tag: "scrap/c" }),
  hits("......5.........", { bar: 104, tag: "groan/b" }),
  hits("....4.......4...", { bar: 106, tag: "stick" }),
  hits("..........6.....", { bar: 107, tag: "scrap/a" }),
  hits("......6.........", { bar: 109, tag: "groan/c" }),
  hits("....5.....4..5..", { bar: 110, tag: "stick" }),
  hits("..........7.....", { bar: 111, tag: "scrap/e" }),
  hits("....6.........6.", { bar: 112, tag: "scrap/b" }),
  hits("..5...5...5..5..", { bar: 113, tag: "stick" }),
  hits("........8.......", { bar: 114, tag: "groan/a" }),
  hits("....7.....7.....", { bar: 115, tag: "scrap/d" }),
  hits("....8..8..8.....", { bar: 116, tag: "scrap/a" }),
);

const PLATES = [
  hits("....|....|..6.|....", { tag: "brake" }),
  hits("....|....|....|...7", { bar: 1, tag: "scrap/b" }),
  hits("....|..5.|....|....", { bar: 2, tag: "brake-low" }),
  hits("....|....|....|..75", { bar: 3, tag: "brake" }),
].flat();

export const scraps: Hit[] = still(
  byTime(
    hits("....|....|....|...5", { bar: 23, tag: "brake" }),
    within(shift(repeat(PLATES, 4, 4), 48), 48, 62),
    within(shift(repeat(PLATES, 4, 8), 64), 64, 95),
    CREAKS,
    within(shift(repeat(PLATES, 4, 4), 120), 120, 134),
    within(shift(repeat(PLATES, 4, 6), 136), 136, 160),
    within(shift(repeat(PLATES, 4, 4), 168), 168, 183),
  ),
);

export const swells: Hit[] = [
  { step: at(16), vel: 0.7 },
  { step: at(24), vel: 0.4 },
  { step: at(48), vel: 0.4 },
  { step: at(64), vel: 0.8 },
  { step: at(80), vel: 0.5 },
  { step: at(96), vel: 0.7 },
  { step: at(136), vel: 0.8 },
  { step: at(152), vel: 0.6 },
];

export const booms: Hit[] = [
  { step: at(29), vel: 0.6 },
  { step: at(32), vel: 0.8 },
  { step: at(64), vel: 0.6 },
  { step: at(96), vel: 1 },
  { step: at(136), vel: 0.7 },
  { step: at(168), vel: 0.8 },
  { step: at(184), vel: 0.8 },
];

export const falls: Hit[] = [
  { step: at(6, 4), vel: 0.5 },
  { step: at(98, 4), vel: 0.6 },
  { step: at(109, 4), vel: 0.6 },
  { step: at(188, 4), vel: 0.5 },
  { step: at(193, 0), vel: 0.7 },
];

const whisper = (bar: number, tag: "e" | "a", name = "F#2"): Note[] => notes(". . . . | . . . " + name + "! | - - . . | . . . .", { bar, tag });

export const shadow: Note[] = still(
  byTime(
    whisper(18, "e"),
    whisper(19, "a"),
    whisper(20, "e", "G#2"),
    whisper(22, "e"),
    whisper(23, "a"),
    whisper(24, "e"),
    whisper(25, "a"),
    whisper(26, "e", "G#2"),
  ),
);

export const peel: Note[] = still(
  byTime(
    whisper(185, "a"),
    whisper(186, "e", "A2"),
    whisper(187, "a"),
    whisper(188, "e"),
    whisper(189, "a"),
    whisper(190, "e", "A2"),
    whisper(191, "a"),
    whisper(192, "e"),
    whisper(194, "a"),
  ),
);

export const under: Note[] = still(
  byTime(
    ...[17, 18, 19, 20, 21, 22, 23].map((bar) => notes("F#1! - - - | - - . . | . . . . | . . . .", { bar })),
    ...[24, 25, 26].map((bar) => notes("F#1! - - - | - - - . | . . F#1 - | - - . .", { bar })),
    ...[27, 28].map((bar) => notes("F#1! - - - | - - . . | . . . . | . . . .", { bar })),
    ...[185, 186, 187].map((bar) => notes("F#1! - - - | - - - . | . . F#1 - | - - . .", { bar })),
  ),
);

export const twist: Note[] = still([
  { step: at(98), len: 88, midi: 30, vel: 0.7 },
  { step: at(103, 8), len: 88, midi: 28, vel: 0.8, glide: true },
  { step: at(109), len: 88, midi: 35, vel: 0.9, glide: true },
  { step: at(114, 8), len: 40, midi: 37, vel: 1, glide: true },
]);

export const bursts: Hit[] = [
  { step: at(16), vel: 1 },
  { step: FLARE, vel: 1 },
];
