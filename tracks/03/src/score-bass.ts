import { ask, at, byTime, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { FILLS, FLASHES, still } from "./plan.ts";

export type Said = Note & { from?: "teeth" | "e"; sway?: number; shake?: number; drop?: number };

type Lane = "anchor" | "growl" | "e" | "a" | "drawn" | "fall" | "gun" | "stab" | "settle" | "sub";
type Riff = Partial<Record<Lane, readonly string[]>>;

const REST = ". . . . | . . . . | . . . . | . . . .";

const place = (riff: Riff, lane: Lane, bar: number): Note[] =>
  (riff[lane] ?? []).flatMap((pattern, index) =>
    notes(pattern === "" ? REST : pattern, { bar: bar + index, tag: lane, ...(lane === "gun" ? { res: 2 / 3 } : {}) }),
  );

const HIT = "F#1! . . . | . . . . | . . . . | . . . .";

const call = (said: boolean): Riff => ({
  anchor: [HIT, HIT, HIT, HIT],
  growl: [
    ". . F#1 - | - - . . | . . . . | . . . .",
    ". . F#1 - | - - . . | . . . . | . . F#1 -",
    ". . F#1 - | - - . . | . . . . | . . . .",
    "",
  ],
  e: [". . . . | . . . F#2! | - - . . | . . . .", "", ". . . . | . . . " + (said ? "A2" : "G#2") + "! | - - . . | . . . .", ""],
  a: ["", ". . . . | . . . F#2! | - - . . | . . . .", "", ""],
  fall: ["", "", "", ". . F#2! - | - - - . | . . . . | . . . ."],
  gun: ["", "", "", ". . . . . . . . . . . . F#2 F#2 F#2 F#2 F#2 F#2 . . . . . ."],
  stab: [
    ". . . . | . . . . | . . . . | D3! - . .",
    ". . . . | . . . . | . . . . | D3 . . .",
    ". . . . | . . . . | . . . . | C#3! - . .",
    ". . . . | . . . . | . . . . | D3! - . .",
  ],
  sub: [
    "F#1! - F#1 - | - - - F#1 | - - F#1 - | D1 - - .",
    "F#1! - F#1 - | - - - F#1 | - - F#1 - | D1 . F#1 .",
    "F#1! - F#1 - | - - - " + (said ? "A1" : "G#1") + " | - - F#1 - | C#1 - - .",
    "F#1! - F#1 - | - - - . | F#1 - - - | D1 - - .",
  ],
});

const rested = (riff: Riff, name: string): Riff => {
  const change = (lane: Lane, pattern: string): readonly string[] => [...(riff[lane] ?? ["", "", "", ""]).slice(0, 3), pattern];
  const low = name.replace(/\d/u, (digit) => String(Number(digit) - 1));
  return {
    ...riff,
    gun: change("gun", ""),
    stab: change("stab", ""),
    settle: change("settle", ". . . . | . . . . | " + name + "! - - - | - - . ."),
    sub: change("sub", "F#1! - F#1 - | - - - . | " + low + " - - - | - - . ."),
  };
};

const push = (said: boolean): Riff => ({
  anchor: [HIT, HIT, HIT, HIT],
  growl: [
    ". . F#1 - | . F#1 . . | . . . F#1 | . . . .",
    ". . F#1 - | - - . . | . . . . | . . . .",
    ". . F#1 - | . F#1 . . | . . . F#1 | . . . .",
    "",
  ],
  e: [". . . . | . . . F#2! | - - . . | . . . .", "", ". . . . | . . . " + (said ? "A2" : "G#2") + "! | - - . . | . . . .", ""],
  a: ["", ". . . . | . . . F#2! | - - . . | . . . .", "", ""],
  gun: ["", ". . . . . . . . . . . . . . . . . . . . . F#2 F#2 F#2", "", ". . . F#2 F#2 F#2 F#2 F#2 F#2 . . . . . . . . . . . . . . ."],
  settle: ["", "", "", ". . . . | . . . . | F#2! - - - | - - . ."],
  stab: [
    ". . . . | . . . . | . . . . | D3! - . .",
    ". . . . | . . . . | . . . . | D3 . . .",
    ". . . . | . . . . | . . . . | C#3! - . .",
    "",
  ],
  sub: [
    "F#1! - F#1 - | - F#1 . F#1 | - - F#1 - | D1 - - .",
    "F#1! - F#1 - | - - - F#1 | - - F#1 - | D1 . . .",
    "F#1! - F#1 - | - F#1 . " + (said ? "A1" : "G#1") + " | - - F#1 - | C#1 - - .",
    "F#1! - F#1 - | - - . . | F#1 - - - | - - . .",
  ],
});

const climb = (said: boolean): Riff => {
  const root = said ? "A1" : "E1";
  return {
    anchor: [HIT, HIT, (said ? "A1" : "E2") + "! . . . | . . . . | . . . . | . . . .", "D2! . . . | . . . . | . . . . | . . . ."],
    growl: [
      ". . F#1 - | - - . . | . . . . | . . F#1 -",
      ". . F#1 - | - - . . | . . . . | . . F#1 -",
      ". . " + (said ? "A1" : "E2") + " - | - - . . | . . . . | . . " + (said ? "A1" : "E2") + " -",
      "",
    ],
    e: [". . . . | . . . F#2! | - - . . | . . . .", "", ". . . . | . . . " + (said ? "C#3" : "B2") + "! | - - . . | . . . .", ""],
    a: ["", ". . . . | . . . " + (said ? "A2" : "G#2") + "! | - - . . | . . . .", "", ""],
    fall: ["", "", "", ". . D3! - | - - - . | . . . . | . . . ."],
    gun: ["", "", "", ". . . . . . . . . . . . C#3 C#3 C#3 C#3 C#3 C#3 . . . . . ."],
    stab: [
      ". . . . | . . . . | . . . . | D3! - . .",
      ". . . . | . . . . | . . . . | C#3! - . .",
      ". . . . | . . . . | . . . . | E3! - . .",
      ". . . . | . . . . | . . . . | C#3! - . .",
    ],
    sub: [
      "F#1! - F#1 - | - - - F#1 | - - F#1 - | D1 - F#1 .",
      "F#1! - F#1 - | - - - F#1 | - - F#1 - | C#1 - F#1 .",
      root + "! - " + root + " - | - - - " + root + " | - - " + root + " - | E1 - " + root + " .",
      "D1! - D1 - | - - - . | C#1 - - - | C#1 - - .",
    ],
  };
};

const altered = (riff: Riff, bars: ReadonlyArray<Partial<Record<Lane, string>>>): Riff => {
  const out: Riff = { ...riff };
  bars.forEach((lanes, bar) => {
    for (const [name, pattern] of Object.entries(lanes)) {
      const key = name as Lane;
      out[key] = (out[key] ?? ["", "", "", ""]).map((old, index) => (index === bar ? pattern : old));
    }
  });
  return out;
};

const ANSWERED = altered(climb(false), [
  {},
  {
    growl: "",
    a: "",
    drawn: ". . . . | . . . G#2! | - - - - | - - - .",
    stab: "",
    sub: "F#1! - . . | . . . . | . . . . | . . . .",
  },
  {},
  {
    gun: ". . . . . . . . . . . . C#3 C#3 C#3 C#3 C#3 C#3 C#3 C#3 C#3 C#3 C#3 C#3",
    stab: "",
    sub: "D1! - D1 - | - - - . | C#1 - - - | . . . .",
  },
]);
const UNANSWERED = altered(rested(climb(false), "C#3"), [
  {
    growl: ". . F#1 - | - - . . | . . . . | . . . .",
    e: ". . . . | . . . F#2! | - . . . | . . . .",
    stab: "",
    sub: "F#1! - F#1 - | - - - . | . . . . | . . . .",
  },
  {
    growl: ". . F#1 - | - - . . | . . . . | . . . .",
    e: ". . . . | . . . G#2! | - - . . | . . . .",
    a: ". . . . | . . . . | . . . . | . F#2! - -",
    stab: "",
    sub: "F#1! - F#1 - | - - - G#1 | - - - . | . F#1 - -",
  },
]);

const DOUBLE: Riff = {
  anchor: [HIT, HIT, HIT, HIT],
  growl: ["", ". . . . | . . . . | . . . F#1 | . . . .", "", ""],
  e: [
    ". . . . | . . F#2! - | - - . . | . . . .",
    ". . . F#2 | - . . . | . . . . | . . . .",
    ". . . . | . . G#2! - | - - . . | . . . .",
    "",
  ],
  a: [
    ". . . F#2 | - . . . | . . . . | . . . .",
    ". . . . | . . F#2! - | - - . . | . . . .",
    ". . . G#2 | - . . . | . . . . | . . . .",
    "",
  ],
  fall: ["", "", "", ". . F#2! - | - - - . | . . . . | . . . ."],
  gun: ["", ". . . . . . . . . . . . . . . . . . F#2 F#2 F#2 F#2 F#2 F#2", "", ""],
  settle: ["", "", "", ". . . . | . . . . | F#2! - - - | - - . ."],
  stab: [
    ". . . . | . . . . | . . . . | D3! - . D3",
    "",
    ". . . . | . . . . | . . . . | C#3! - . C#3",
    "",
  ],
  sub: [
    "F#1! - - F#1 | - . F#1 - | - - F#1 - | D1 - - .",
    "F#1! - - F#1 | - . F#1 - | - - F#1 - | F#1 - - .",
    "F#1! - - G#1 | - . G#1 - | - - F#1 - | C#1 - - .",
    "F#1! - F#1 - | - - - . | F#1 - - - | - - . .",
  ],
};

const only = (riff: Riff, bars: number): Riff =>
  Object.fromEntries(Object.entries(riff).map(([lane, list]) => [lane, list.slice(0, bars)]));

const FORM: ReadonlyArray<readonly [bar: number, riff: Riff]> = [
  [32, call(false)],
  [36, rested(call(false), "F#2")],
  [40, call(false)],
  [44, push(false)],
  [48, ANSWERED],
  [52, UNANSWERED],
  [56, DOUBLE],
  [60, only(DOUBLE, 2)],
  [168, call(true)],
  [172, climb(true)],
  [176, push(true)],
  [180, only(climb(true), 3)],
];

const open = <T extends Note>(events: readonly T[]): T[] =>
  still(events).filter((note) => FILLS.every(({ to, unit }) => note.step < at(to) - 16 * unit || note.step >= at(to)));

export type Span = readonly [from: number, to: number];
const parted = <T extends Note>(events: readonly T[], spans: readonly Span[]): T[] =>
  events.flatMap((event) => {
    const end = event.step + event.len;
    if (spans.some(([from, to]) => event.step >= from && event.step < to)) return [];
    const start = spans.find(([from]) => event.step < from && end > from)?.[0];
    return [start === undefined ? event : { ...event, len: start - event.step }];
  });

const lane = (name: Lane): Note[] => open(byTime(...FORM.map(([bar, riff]) => place(riff, name, bar))));

export const anchor = lane("anchor");
export const growl = lane("growl");
const drawn: Said[] = lane("drawn").map((note) => ({ ...note, tag: "a", sway: 1.2 }));
export const mouth: Said[] = byTime<Said>(lane("e"), lane("a"), drawn);
export const fall = lane("fall");
export const gun = lane("gun");
export const stab = lane("stab");
const ENDINGS = [
  [139, 42, "e"],
  [143, 42, "settle"],
  [151, 43, "settle"],
  [155, 42, "e"],
  [159, 42, "settle"],
] as const;
const endings = (tag: "e" | "a" | "settle"): Note[] =>
  ENDINGS.filter(([, , said]) => said === tag).map(([bar, midi]) => ({ step: at(bar, 8), len: tag === "settle" ? 6 : 4, midi, vel: 1, tag }));

export const rest = byTime(lane("settle"), open(endings("settle")));

const asked = [ask(at(62), 49), ask(at(134), 49)];
export const question: Note[] = asked.flatMap(({ notes: list }) => list);
export const questionStrokes: Hit[] = asked.map(({ stroke }) => stroke);

const ROLL = [
  "F#1! - - F#1 | - - F#1 - | F#1 - - F#1 | - - F#1 .",
  "F#1! - - F#1 | - - B1 - | - F#1 - E1 | - - F#1 .",
  "E1! - - E1 | - - E1 - | G1 - - G1 | - - G1 .",
  "F#1! - - F#1 | - - C#2 - | - . B1 - | - - . .",
] as const;
const ROLL_B = [
  "F#1! - - F#1 | - - F#1 - | F#1 - - F#1 | - - F#1 .",
  "F#1! - - F#1 | - - B1 - | - F#1 - E1 | - - F#1 .",
  "E1! - - E1 | - - E1 - | D1 - - D1 | - - E1 .",
  "C#1! - - C#1 | - - C#2 - | - . C#2 - | - - . .",
] as const;

const ROLL_C = [
  "F#1! - . F#1 | - . F#1 - | . F#1 - . | F#1 - F#1 .",
  "F#1! - . F#1 | - . B1 - | . F#1 - . | E1 - F#1 .",
  "E1! - . E1 | - . E1 - | . G1 - . | G1 - G1 .",
  "F#1! - . F#1 | - . C#2 - | - - B1 - | - - . .",
] as const;
const ROLL_HALF = [
  "F#1! - - - | - - . F#1 | - - - - | . . . .",
  "F#1! - - - | - - . . | E1 - - - | . . . .",
  "E1! - - - | - - . E1 | - - - - | . . . .",
  "C#1! - - - | - - . . | C#2 - - - | . . . .",
] as const;

const lastSettles = (events: readonly Note[]): Note[] => events.map((note, index) => (index === events.length - 1 ? { ...note, tag: "settle" } : note));

const rolled = (bar: number, bars: readonly string[]): Note[] =>
  lastSettles(bars.flatMap((pattern, index) => notes(pattern, { bar: bar + index, tag: "roll" })));

type Reply = { bar: number; e: string; a: string; low: string; asks?: Partial<Said>; answers?: Partial<Said> };
const REPLIES: readonly Reply[] = [
  { bar: 73, e: "F#2! - . . | . . . .", a: ". . . . | . F#2! - .", low: "F#1 - . . | . F#1 - ." },
  { bar: 75, e: "G#2! - . . | . . . .", a: ". . . . | . F#2! - -", low: "G#1 - . . | . F#1 - -", answers: { sway: 0.9 } },
  { bar: 77, e: "B2! - - . | . . . .", a: ". . . . | . G#2! - -", low: "B1 - - . | . G#1 - -", answers: { sway: 1.6 } },
  { bar: 81, e: "", a: ". . . . | B2! - - -", low: ". . . . | B1 - - -", answers: { sway: 2.6, shake: 0.2 } },
  { bar: 83, e: "E3! - - - | . . . .", a: ". . . . | D3! - - -", low: ". . . . | D2 - - -", asks: { from: "teeth" }, answers: { from: "e", sway: 3.6, shake: 0.35 } },
  { bar: 85, e: "G#3! - - - | . . . .", a: ". . . . | E3! - - -", low: "", asks: { from: "teeth" }, answers: { from: "e", shake: 0.5, drop: 24 } },
  { bar: 147, e: "E3! - - . | . . . .", a: ". . . . | A2! - - -", low: "A1 - - . | A1 - - -", answers: { sway: 1.6 } },
  { bar: 150, e: "D3! - - . | . . . .", a: ". . . . | . B2! - -", low: "G1 - - . | . G1 - -", answers: { sway: 0.9 } },
];
export const pauses: readonly Span[] = REPLIES.map(({ bar }) => [at(bar, 8), at(bar + 1)]);
const half = (bar: number, pattern: string, tag?: string): Said[] =>
  notes(pattern, tag === undefined ? {} : { tag }).map((note) => ({ ...note, step: note.step + at(bar, 8) }));
const asking = REPLIES.flatMap(({ bar, e, asks }) => half(bar, e, "e").map((note) => ({ ...note, ...asks })));
const answering = REPLIES.flatMap(({ bar, a, answers }) => half(bar, a, "a").map((note) => ({ ...note, ...answers })));
const under = REPLIES.flatMap(({ bar, low, answers }) =>
  half(bar, low).map((note, index, list) => (answers?.sway !== undefined && index === list.length - 1 ? { ...note, sway: answers.sway, tag: "settle" } : note)),
);

export const rolling = open(
  byTime(rolled(64, ROLL), rolled(68, ROLL_B), rolled(72, ROLL), rolled(76, ROLL_B), rolled(80, ROLL_C), rolled(84, ROLL_B), rolled(88, ROLL_HALF), rolled(92, ROLL_B)),
);
export const roll = parted(rolling, pauses);

type Cell = { step: number; len: number; degree: 0 | 1 | 2; tag: "low" | "mid" | "high" };
const FIVE = [
  { step: 0, len: 2, degree: 0, tag: "low" },
  { step: 2, len: 1, degree: 1, tag: "mid" },
  { step: 3, len: 1.5, degree: 2, tag: "high" },
] as const satisfies readonly Cell[];
const FIVE_UPPER = [
  { step: 0, len: 1.5, degree: 0, tag: "low" },
  { step: 2, len: 2.5, degree: 2, tag: "high" },
] as const satisfies readonly Cell[];
const FIVE_QUICK = [
  { step: 0, len: 1, degree: 0, tag: "low" },
  { step: 1, len: 1, degree: 1, tag: "mid" },
  { step: 2, len: 1, degree: 0, tag: "low" },
  { step: 3, len: 1.5, degree: 2, tag: "high" },
] as const satisfies readonly Cell[];

const fives = (bar: number, bars: number, pitches: readonly [number, number, number], cells: readonly Cell[] = FIVE): Note[] => {
  const out: Note[] = [];
  const end = at(bar + bars);
  for (let start = at(bar); start < end; start += 5) {
    for (const cell of cells) {
      const step = start + cell.step;
      const room = Math.min(end, Math.ceil((step + 0.01) / 16) * 16) - step;
      if (step >= end || room < 0.5) continue;
      out.push({ step, len: Math.min(cell.len, room), midi: pitches[cell.degree], vel: cell.degree === 0 ? 1 : 0.85, tag: cell.tag });
    }
  }
  return out;
};

const PATHS: ReadonlyArray<readonly [bar: number, bars: number, pitches: readonly [number, number, number], cells?: readonly Cell[]]> = [
  [136, 3.5, [30, 42, 50]],
  [140, 3.5, [30, 42, 49]],
  [144, 3.5, [33, 45, 52], FIVE_UPPER],
  [148, 3.5, [31, 43, 50], FIVE_UPPER],
  [152, 3.5, [30, 42, 50], FIVE_QUICK],
  [156, 3.5, [30, 42, 49], FIVE_QUICK],
];
const FADING = [160, 5, [30, 42, 49]] as const;

export const five = parted(
  open(
    byTime(
      ...PATHS.map(([bar, bars, pitches, cells]) => fives(bar, bars, pitches, cells)),
      fives(...FADING)
        .filter((note) => note.tag !== "low")
        .map((note) => ({ ...note, vel: note.vel * (1 - (note.step - at(160)) / at(12)) })),
    ),
  ),
  pauses,
);

const ROAR = [
  "F#1! - . . | . . . . | F#1 - - . | F#1 - - .",
  "F#1! - - - | - - . . | . . F#1 - | - - . .",
  "F#1! - - - | - - . . | . . . . | A1 - - .",
  "G1! - - - | - - . . | . . F#1 - | - - - .",
] as const;
const ROAR_B = [
  "F#1! - - - | - - . . | . . . . | F#1 - - .",
  "F#1! - - - | - - . . | . . F#1 - | - - . .",
  "D1! - - - | - - . . | . . . . | D1 - - .",
  "C#1! - - - | - - . . | . . C#2 - | - - - .",
] as const;

const roared = (patterns: readonly string[], bar: number): Note[] => {
  const list = patterns.flatMap((pattern, index) => notes(pattern, { bar: bar + index, tag: "roar" }));
  return patterns.length === 4 ? lastSettles(list) : list;
};

export const roar = open(byTime(roared(ROAR, 120), roared(ROAR_B, 124), roared(ROAR, 128), roared(ROAR_B.slice(0, 2), 132)));

const REPLY = [
  ". . . . | . . . . | . . . F#2 | - . . .",
  ". . . . | . . . . | . . . . | . . A2 -",
  ". . . . | . . . . | . . . F#2 | - . . .",
] as const;

export const reply: Said[] = open(
  byTime<Said>(
    endings("e"),
    asking,
    answering,
    [88, 89, 90, 91].flatMap((bar, index) => notes(". . . . | . . . . | . . . . | F#2! - - .", { bar, tag: index % 2 === 0 ? "e" : "a" })),
    ...[121, 125, 129].map((bar, turn) =>
      REPLY.flatMap((pattern, index) => notes(pattern, { bar: bar + index, tag: (index + turn) % 2 === 0 ? "e" : "a" })),
    ),
  ),
);

const FLASH_NOTES: Record<number, Pick<Said, "midi" | "tag" | "from"> & { len?: number }> = {
  70.5: { midi: 47, tag: "a" },
  76: { midi: 42, tag: "e" },
  81.5: { midi: 50, tag: "e", len: 3, from: "teeth" },
  92.5: { midi: 42, tag: "a" },
};

export const lit: Said[] = open(
  FLASHES.flatMap((step) => {
    const found = FLASH_NOTES[step / 16];
    return found === undefined ? [] : [{ step, len: 7, vel: 1, ...found }];
  }),
);

const grounded = <T extends Note>(events: readonly T[]): T[] =>
  events.map((note) => ({ ...note, midi: note.midi < 28 ? note.midi + 12 : note.midi >= 40 ? note.midi - 12 : note.midi }));

const steady = (bar: number, bars: number, root: string): Note[] =>
  Array.from({ length: bars }, (_, index) => notes(root + "! - - - | - - . " + root + " | - - " + root + " - | - - - .", { bar: bar + index })).flat();

const landing = (bar: number, root: string): Note[] =>
  lastSettles(notes(root + "! - - - | - - . . | " + root + " - - - | - - . .", { bar }));

const askedLow: Note[] = [62, 134].flatMap((bar) => notes("F#1! - - - | . . . . | . . . . | . . . .", { bar }));

export const sub: Said[] = byTime<Said>(
  grounded(lane("sub")),
  grounded(drawn).map((note) => ({ ...note, tag: "settle" })),
  grounded(roll),
  grounded(under),
  grounded(roar),
  askedLow,
  parted(
    open(
      byTime(
        steady(136, 7, "F#1"),
        landing(143, "F#1"),
        steady(144, 4, "A1"),
        steady(148, 3, "G1"),
        landing(151, "G1"),
        steady(152, 7, "F#1"),
        landing(159, "F#1"),
      ),
    ),
    pauses,
  ),
);

const bedBar = "F#1 - - - | - - - - | - - - - | - - . .";
export const bedding = open(
  byTime(
    Array.from({ length: 22 }, (_, index) => notes(bedBar, { bar: 40 + index })).flat(),
    Array.from({ length: 16 }, (_, index) => notes(bedBar, { bar: 168 + index })).flat(),
  ),
);
export const breaths: readonly Span[] = [[at(52, 9), at(53)]];
export const bed = parted(bedding, breaths);
