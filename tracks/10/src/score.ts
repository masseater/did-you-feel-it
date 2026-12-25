import { ask, at, byTime, hits, humanize, knockAt, loosen, notes, repeat, shift, swing, waitOf, type Hit, type Note } from "../../../common/src/index.ts";
import { FIRST_SLIP, FIRST_STOP, SECOND_SLIP, SECOND_STOP } from "./plan.ts";

export const TRACK = 10;
const over = (pattern: string, fromBar: number, toBar: number, options: { every?: number; vel?: number } = {}): Hit[] =>
  repeat(hits(pattern, { bar: fromBar, vel: options.vel ?? 1 }), options.every ?? 1, Math.ceil((toBar - fromBar) / (options.every ?? 1))).filter(
    (hit) => hit.step < at(toBar),
  );

type Span = readonly [from: number, to: number];
export const PAUSES: readonly Span[] = [39, 119, 159].map((bar) => [at(bar, 12), at(bar + 1)]);
const NOTHING: Span = [at(160), at(161)];
export const STOPS: readonly Span[] = [[FIRST_SLIP + FIRST_STOP, at(44)], [SECOND_SLIP + SECOND_STOP, at(124)]];
export const HOLES = [40, 64, 120, 140, 177] as const;

const fills: ReadonlyArray<{ to: number; unit: number }> = [
  { to: 32, unit: 0.5 },
  { to: 56, unit: 1 },
  { to: 72, unit: 1 },
  { to: 80, unit: 0.5 },
  { to: 88, unit: 2 },
  { to: 132, unit: 1 },
  { to: 140, unit: 0.5 },
  { to: 169, unit: 1 },
  { to: 184, unit: 2 },
];
export const fill = fills.flatMap(({ to, unit }) => loosen(to, { unit, softer: 0.84 }));
const FILLED: readonly Span[] = fills.map(({ to, unit }) => [at(to) - 16 * unit, at(to)]);
export const BARED: readonly Span[] = fills.map(({ to, unit }) => [at(to) - 16 * unit, at(to) - 4 * unit]);

const outside = <T extends { step: number }>(events: readonly T[], spans: readonly Span[]): T[] =>
  events.filter((event) => spans.every(([from, to]) => event.step < from || event.step >= to));
const playing = <T extends { step: number }>(events: readonly T[]): T[] => outside(events, [...PAUSES, NOTHING, ...STOPS]);
const loose = <T extends { step: number }>(events: readonly T[]): T[] => outside(playing(events), FILLED);
const bared = (events: readonly Note[]): Note[] =>
  events.flatMap((note): Note[] => {
    const span = BARED.find(([from, to]) => note.step >= from && note.step < to);
    if (span === undefined) return [note];
    const { tag, ...head } = note;
    void tag;
    return note.step === span[0] && note.step % 16 === 0 ? [{ ...head, len: Math.min(note.len, (span[1] - span[0]) / 12) }] : [];
  });

const lean = <T extends { step: number; free?: boolean }>(events: readonly T[], percent = 53): T[] =>
  swing(events, percent).map((event) => (Number.isInteger(event.step) ? event : { ...event, free: true }));

const TWICE = "X... .... ..X. ....";
const ONCE = "X... .... .... ....";
const BACKBEAT = ".... X... .... X...";

const everyKick = byTime(
  over(TWICE, 12, 36),
  over(ONCE, 36, 39),
  over(TWICE, 40, 88),
  over(ONCE, 104, 112, { vel: 0.85 }),
  over(TWICE, 112, 118),
  over(TWICE, 120, 156),
  over(ONCE, 156, 159),
  over(TWICE, 161, 192),
  over(ONCE, 192, 196),
);
const HEARTBEATS = [87, 183] as const;
export const kick = playing(everyKick).filter((hit) => (hit.step % 16 === 0 && HEARTBEATS.every((bar) => hit.step !== at(bar))) || loose([hit]).length > 0);

export const snare = loose(
  byTime(over(BACKBEAT, 14, 38), over(BACKBEAT, 40, 88), over(BACKBEAT, 108, 118, { vel: 0.92 }), over(BACKBEAT, 120, 158), over(BACKBEAT, 161, 192)),
);

export const ghost = loose(
  lean(
    humanize(
      byTime(
        over(".... ...o .g.. ...g", 20, 36, { vel: 0.8 }),
        over(".... ...o .g.. ...g | .... ...o .g.. ..go", 48, 88, { every: 2 }),
        over(".... ...o .g.. ...g", 112, 118),
        over(".... ...o .g.. ...o | ..g. ...o .g.o ...g", 124, 156, { every: 2 }),
        over(".... ...o .g.. ...o | ..g. ...o .g.o ...g", 161, 190, { every: 2 }),
      ),
      "ghost",
      0.12,
    ),
  ),
);

export const hat = loose(
  lean(
    humanize(
      byTime(
        over("o.x. o.x. o.x. o.x.", 4, 20, { vel: 0.75 }),
        over("o.x. o.x. o.x. o.xg", 20, 38),
        over("xgxg xgxg xgxg xgxg", 40, 44),
        over("o.x. o.x. o.x. o.x.", 44, 48),
        over("o.x. o.xg o.x. ogx.", 48, 64),
        over("ogxg ogxg ogxg ogxg", 64, 88),
        over("o.x. o.x. o.x. o.x.", 104, 112, { vel: 0.7 }),
        over("ogxg ogxg ogxg ogxg", 112, 118),
        over("xgxg xgxg xgxg xgxg", 120, 124),
        over("ogxg ogxg ogxg ogxg", 124, 158),
        over("ogxg ogxg ogxg ogxg", 161, 184),
        over("o.x. o.x. o.x. o.x.", 184, 196, { vel: 0.8 }),
      ),
      "hat",
      0.1,
    ),
  ),
);

export const open = loose(
  byTime(
    over(".... .... .... ..x.", 24, 36, { every: 2 }),
    over(".... .... .... ..x.", 57, 88, { every: 2 }),
    over("..x. .... .... ....", 124, 156, { every: 2 }),
    over("..x. .... .... ....", 161, 184, { every: 2 }),
  ),
);

export const ride = loose(
  humanize(
    byTime(over("x... o... x... o...", 72, 88), over("x.o. x.o. x.o. x.o.", 132, 152), over("x.o. x.o. x.o. x.o.", 169, 184)),
    "ride",
    0.08,
  ),
);

export const crash = byTime(
  [16, 40, 44, 56, 72, 80, 120, 124, 132, 148, 161, 169, 184].flatMap((bar) => hits("X", { bar })),
  [64, 140, 177].flatMap((bar) => hits("....X", { bar })),
);

const CUTS = ["0.2.4.6789abc.ef", "0.2.4.67.9abc.ef", "0.2.4.6789a.c.ef", "0.2.4.67ab9ae.ee"] as const;
const chops = (fromBar: number, toBar: number): Hit[] =>
  Array.from({ length: toBar - fromBar }, (_, bar) =>
    [...CUTS[bar % 4]!].flatMap((symbol, step): Hit[] =>
      symbol === "."
        ? []
        : [{ step: at(fromBar + bar, step), vel: step % 8 === 4 ? 1 : 0.86, tag: String((bar % 4) * 16 + Number.parseInt(symbol, 16)) }],
    ),
  ).flat();
export const breaks = loose(byTime(chops(112, 118), chops(120, 159), chops(161, 184)));

export const clank = [0, 4, 8, 12, 16, 24, 32, 88, 92, 96, 100, 184, 188, 192, 196].flatMap((bar) => hits("X", { bar }));

const IRON = byTime(
  hits("...... x. .... ....", { tag: "low" }),
  hits("....... o ...x ....", { tag: "high" }),
  hits(".... .... .... ..o.", { tag: "pipe" }),
  hits(".... .... ..o. ....", { bar: 1, tag: "mid" }),
  hits(".... .... .... ...x", { bar: 1, tag: "high" }),
);
const irons = (fromBar: number, toBar: number): Hit[] => repeat(shift(IRON, fromBar), 2, Math.floor((toBar - fromBar) / 2));
export const iron = loose(lean(byTime(irons(20, 36), irons(48, 88), irons(112, 118), irons(124, 156), irons(161, 183), irons(184, 192))));

const HOOK: readonly Note[] = notes(". . . G#5! - - D#5! - - - - - . . . .").map((note) =>
  note.len > 3 ? { ...note, tag: "settle" } : note,
);
const ASKED = [95, 103] as const;
const LAST_ASK = 197;
const oddBars = (fromBar: number, toBar: number): number[] =>
  Array.from({ length: toBar - fromBar }, (_, index) => fromBar + index).filter((bar) => (bar - fromBar) % 2 === 1);
export const ice = byTime(
  ...[...oddBars(0, 38), 41, 42, ...oddBars(44, 118), 121, 122, 123, ...oddBars(124, 158), ...oddBars(161, 183), ...oddBars(184, 196)]
    .filter((bar) => !ASKED.some((asked) => asked === bar) && BARED.every(([from, to]) => at(bar, 14) <= from || at(bar, 3) >= to))
    .map((bar) => shift(HOOK, bar)),
);
const asks = [...ASKED, LAST_ASK].map((bar) => ask(at(bar), 80, { vel: bar === LAST_ASK ? 1 : 0.9, hold: 6 }));
export const question = asks.flatMap((asked) => asked.notes);

type Top = "D2" | "D#2" | "E2" | "F#2" | "G#2" | "A2";
const strain = (bar: number, top: Top): Note[] => notes(". . . . . . . . C#2! - - - - - . .", { bar, tag: top });
const landing = (bar: number): Note[] => notes("C#2! - - - - - . . . . . . . . . .", { bar, tag: "settle" });

const twoHits = (bar: number, top: Top, pickup: boolean): Note[] => {
  const pull = (offset: number): Note[] =>
    byTime(notes("C#2! - . . . . " + (pickup ? "C#3" : ".") + " . . . . . . . . .", { bar: bar + offset }), strain(bar + offset, top));
  return byTime(
    notes("C#2! - . . . . . . . . C#2 . . C#2 . .", { bar }),
    pull(1),
    landing(bar + 2),
    notes(". . . . . . . . . . C#2 . . C#2 . .", { bar: bar + 2 }),
    pull(3),
  );
};

const PACKETS = "C#2! . C#2 . . C#2 . . . . C#2! . . C#2 . .";
const LOWER = "C#2! . C#2 . . C#2 . . . . B1! . . B1 . .";
const TO_E = "C#2! . C#2 . . C#2 . . . . E2! . . E2 . .";
const threeHits = (bar: number, top: Top): Note[] =>
  byTime(
    landing(bar),
    notes(". . . . . . . . . . C#2! . . C#2 . .", { bar }),
    notes(PACKETS, { bar: bar + 1 }),
    notes(bar >= 169 ? TO_E : LOWER, { bar: bar + 2 }),
    notes("C#2! . C#2 . . C#2 . . . . . . . . . .", { bar: bar + 3 }),
    strain(bar + 3, top),
  );

const firstTops: ReadonlyArray<readonly [bar: number, top: Top, pickup: boolean]> = [
  [44, "D2", false],
  [48, "D2", false],
  [52, "D2", false],
  [56, "D#2", false],
  [60, "D#2", false],
  [64, "F#2", true],
  [68, "F#2", true],
  [72, "G#2", true],
  [76, "G#2", true],
  [80, "A2", true],
  [84, "A2", true],
];
const secondTops: ReadonlyArray<readonly [bar: number, top: Top]> = [
  [124, "D2"],
  [128, "D2"],
  [132, "D#2"],
  [136, "D#2"],
  [140, "F#2"],
  [144, "F#2"],
  [148, "G#2"],
  [161, "D2"],
  [165, "D#2"],
  [169, "F#2"],
  [173, "G#2"],
];

const riff = bared(
  playing(
    byTime(
      ...firstTops.map(([bar, top, pickup]) => twoHits(bar, top, pickup)),
      ...secondTops.map(([bar, top]) => threeHits(bar, top)),
      notes("C#2! - . . . . . . . . E2! . . E2 . .", { bar: 177 }),
      ...[178, 179, 180, 181].map((bar) => notes(TO_E, { bar })),
      landing(182),
      notes("C#2! . C#2 . . C#2 . . . . . . . . . .", { bar: 183 }),
      strain(183, "E2"),
    ),
  ),
).filter((note) => !(HOLES as readonly number[]).includes(Math.floor(note.step / 16)) || note.step % 16 === 0 || note.step % 16 >= 4)
  .map((note) => ((HOLES as readonly number[]).includes(note.step / 16) && note.len > 2 ? { ...note, len: 2, tag: undefined! } : note))
  .map(({ tag, ...note }): Note => (tag === undefined ? note : { ...note, tag }));
export const stabs = riff.filter((note) => note.tag === undefined || note.tag === "settle");
export const strains = riff.filter((note) => note.tag !== undefined && note.tag !== "settle");

export const shadow = bared(playing(
  byTime(
    repeat(notes("E2 - . . . . . . . . . . . . . .", { bar: 16 }), 1, 8),
    repeat(notes("E2 - . . . . . . . . E2 . . E2 . .", { bar: 24 }), 1, 12),
    repeat(notes("E2 - . . . . . . . . E2 . . E2 . .", { bar: 184 }), 1, 8),
  ),
));

const below = (note: Note): Note => {
  const midi = (note.midi > 41 ? note.midi - 12 : note.midi) - 12;
  return { ...note, midi: midi < 25 ? midi + 12 : midi, len: note.len > 4 ? note.len : note.len + (note.step % 16 === 0 && note.len > 1 ? 1.5 : 1) };
};
export const groans = [161, 165, 169, 173, 178].map((bar): Note => ({ step: at(bar), len: bar === 178 ? 95 : 63, midi: 37, vel: 1 }));

export const subs = byTime(HEARTBEATS.map((bar): Note => ({ step: at(bar), len: 3, midi: 25, vel: 0.8 })), bared(playing(
  byTime(
    repeat(notes("E2 - - - . . . . . . . . . . . .", { bar: 0, vel: 0.7 }), 1, 16),
    repeat(notes("E2 - - . . . . . . . E2 - . . . .", { bar: 16, vel: 0.7 }), 1, 20),
    repeat(notes("E2 - - . . . . . . . . . . . . .", { bar: 36, vel: 0.7 }), 1, 3),
    stabs.map(below),
    repeat(notes("A2 - - - - - . . . . . . . . . .", { bar: 88, vel: 0.6 }), 1, 24),
    repeat(notes("A2 - - . . . . . . . A2 - . . . .", { bar: 112, vel: 0.7 }), 1, 6),
    repeat(notes("A2 - - . . . . . . . . . . . . .", { bar: 118, vel: 0.7 }), 1, 1),
    repeat(notes("C#2 - - . . . . . . . C#2 - . . . .", { bar: 152, vel: 0.8 }), 1, 4),
    repeat(notes("C#2 - - . . . . . . . . . . . . .", { bar: 156, vel: 0.8 }), 1, 3),
    repeat(notes("E2 - - . . . . . . . E2 - . . . .", { bar: 184, vel: 0.7 }), 1, 8),
    repeat(notes("E2 - - - . . . . . . . . . . . .", { bar: 192, vel: 0.7 }), 1, 5),
  ),
)));

export type Riser = { bar: number; steps: number; fromMidi: number; toMidi: number };
export const risers: readonly Riser[] = [
  { bar: 32, steps: 124, fromMidi: 40, toMidi: 52 },
  { bar: 112, steps: 124, fromMidi: 33, toMidi: 45 },
  { bar: 152, steps: 124, fromMidi: 40, toMidi: 52 },
];

export const impacts: Hit[] = [FIRST_SLIP, SECOND_SLIP].flatMap((start): Hit[] => [
  { step: start, vel: 1 },
  { step: start + 22, vel: 0.86 },
]);
export const halts: Hit[] = [FIRST_SLIP + FIRST_STOP, SECOND_SLIP + SECOND_STOP].map((step) => ({ step, vel: 1 }));

const held = (names: string, bar: number, bars: number, vel = 0.8): Note[] => notes(names, { bar, res: bars * 16, vel: vel / 0.8 });
export const drone = byTime(
  held("E2", 0, 39.75),
  held("B2", 8, 31.75),
  held("C#3+G#3", 64, 24, 0.6),
  held("A2+E3", 88, 31.75),
  held("C#3+G#3", 140, 12, 0.6),
  held("C#3+G#3", 169, 15, 0.6),
  held("E2+B2", 184, 13.5),
);

const STROKE = 2;
const ninthToThird = (ninth: string, third: string, bar: number, bars: number, sayBar: number): Note[] => [
  ...Array.from({ length: Math.ceil((sayBar - bar) / STROKE) }, (_, index) =>
    notes(ninth, { bar: bar + index * STROKE, res: Math.min(STROKE, sayBar - bar - index * STROKE) * 16 - 2, vel: 0.7 + 0.3 * Math.min(1, index / 5) }),
  ).flat(),
  ...notes(third, { bar: sayBar, res: (bar + bars - sayBar) * 16, vel: 1.2, tag: "settle" }),
];
export const third = byTime(
  ninthToThird("D#4", "E4", 72, 16, 86),
  ninthToThird("B3", "C#4", 92, 20, 102),
  ninthToThird("D#4", "E4", 144, 8, 150),
  ninthToThird("D#4", "E4", 173, 11, 182),
);

export const knock: Hit[] = [knockAt(TRACK, 40), knockAt(TRACK, 120), { step: at(160) - waitOf(TRACK), vel: 0.7, tag: "nothing" }];

export type Writing = { step: number; steps: number; which: "first" | "second"; minute: number; minutes: number; levelDb: number };
export const writings: readonly Writing[] = [
  { step: at(40, 1.6), steps: 2.3, which: "first", minute: 0, minutes: 1, levelDb: -28 },
  { step: at(43, 4.8), steps: 9, which: "first", minute: 22, minutes: 4, levelDb: -35 },
  { step: at(64, 1.6), steps: 2.3, which: "first", minute: 4, minutes: 1, levelDb: -29 },
  { step: at(120, 1.6), steps: 2.3, which: "second", minute: 0, minutes: 1, levelDb: -27 },
  { step: at(123, 8.8), steps: 6.6, which: "second", minute: 24, minutes: 3, levelDb: -35 },
  { step: at(140, 1.6), steps: 2.3, which: "second", minute: 4, minutes: 1, levelDb: -28 },
  { step: at(160), steps: 15.5, which: "first", minute: -0.9, minutes: 0.8, levelDb: -36 },
  { step: at(177, 1.6), steps: 2.3, which: "second", minute: 8, minutes: 1, levelDb: -27 },
  { step: at(198), steps: 72, which: "second", minute: -0.8, minutes: 26, levelDb: -34 },
];
export const strokes: Hit[] = asks.map((asked) => asked.stroke);
export const needle: Hit[] = byTime(
  writings.map(({ step, levelDb }): Hit => ({ step, vel: 1 + (levelDb + 27) / 20, tag: "needle", free: true })),
  strokes,
);

const CRACKS: ReadonlyArray<readonly [bar: number, step: number, vel: number, tag: string]> = [
  [2, 6.3, 0.8, "ping3"],
  [4, 9.6, 0.6, "ping5"],
  [6, 2.4, 1, "ping2"],
  [6, 11.7, 0.5, "ping4"],
  [10, 5.2, 0.8, "ping3"],
  [14, 7.9, 0.6, "ping2"],
  [89, 14.3, 0.7, "ping2"],
  [93, 12.8, 0.9, "ping3"],
  [97, 13.6, 0.8, "pingSwarm"],
  [193, 2.2, 0.6, "ping5"],
  [195, 13.1, 0.5, "ping2"],
];
export const cracks: Hit[] = CRACKS.map(([bar, step, vel, tag]) => ({ step: at(bar, step), vel, tag, free: true }));

export const voices: Hit[] = [
  { step: at(36, 8), vel: 1, tag: "question" },
  { step: at(117, 14), vel: 1, tag: "fall" },
  { step: at(156, 8), vel: 1, tag: "question" },
];
export const answers: Hit[] = [at(43, 8), at(160, 7)].map((step) => ({ step, vel: 1, tag: "no" }));
