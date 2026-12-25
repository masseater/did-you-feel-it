import { ask, at, byTime, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { FILLS, FLASHES, still } from "./plan.ts";

type Lane = "anchor" | "growl" | "e" | "a" | "fall" | "gun" | "stab" | "settle" | "sub";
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
  [48, climb(false)],
  [52, rested(climb(false), "C#3")],
  [56, DOUBLE],
  [60, only(DOUBLE, 2)],
  [168, call(true)],
  [172, climb(true)],
  [176, push(true)],
  [180, only(climb(true), 3)],
];

const open = (events: readonly Note[]): Note[] =>
  still(events).filter((note) => FILLS.every(({ to, unit }) => note.step < at(to) - 16 * unit || note.step >= at(to)));

const lane = (name: Lane): Note[] => open(byTime(...FORM.map(([bar, riff]) => place(riff, name, bar))));

export const anchor = lane("anchor");
export const growl = lane("growl");
export const mouth = byTime(lane("e"), lane("a"));
export const fall = lane("fall");
export const gun = lane("gun");
export const stab = lane("stab");
const ENDINGS = [
  [139, 42, "e"],
  [143, 42, "settle"],
  [147, 45, "a"],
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

export const roll = open(
  byTime(rolled(64, ROLL), rolled(68, ROLL_B), rolled(72, ROLL), rolled(76, ROLL_B), rolled(80, ROLL_C), rolled(84, ROLL_B), rolled(88, ROLL_HALF), rolled(92, ROLL_B)),
);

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

export const five = open(
  byTime(
    ...PATHS.map(([bar, bars, pitches, cells]) => fives(bar, bars, pitches, cells)),
    fives(...FADING)
      .filter((note) => note.tag !== "low")
      .map((note) => ({ ...note, vel: note.vel * (1 - (note.step - at(160)) / at(12)) })),
  ),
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

export const reply: Note[] = open(
  byTime(
    endings("e"),
    endings("a"),
    [88, 89, 90, 91].flatMap((bar, index) => notes(". . . . | . . . . | . . . . | F#2! - - .", { bar, tag: index % 2 === 0 ? "e" : "a" })),
    ...[121, 125, 129].map((bar, turn) =>
      REPLY.flatMap((pattern, index) => notes(pattern, { bar: bar + index, tag: (index + turn) % 2 === 0 ? "e" : "a" })),
    ),
  ),
);

const FLASH_NOTES: Record<number, readonly [midi: number, tag: "e" | "a"]> = {
  70.5: [47, "a"],
  76: [42, "e"],
  81.5: [44, "a"],
  92.5: [42, "a"],
};

export const lit: Note[] = open(
  FLASHES.flatMap((step) => {
    const found = FLASH_NOTES[step / 16];
    return found === undefined ? [] : [{ step, len: 7, midi: found[0], vel: 1, tag: found[1] }];
  }),
);

const grounded = (events: readonly Note[]): Note[] =>
  events.map((note) => ({ ...note, midi: note.midi < 28 ? note.midi + 12 : note.midi >= 40 ? note.midi - 12 : note.midi }));

const steady = (bar: number, bars: number, root: string): Note[] =>
  Array.from({ length: bars }, (_, index) => notes(root + "! - - - | - - . " + root + " | - - " + root + " - | - - - .", { bar: bar + index })).flat();

const landing = (bar: number, root: string): Note[] =>
  lastSettles(notes(root + "! - - - | - - . . | " + root + " - - - | - - . .", { bar }));

const askedLow: Note[] = [62, 134].flatMap((bar) => notes("F#1! - - - | . . . . | . . . . | . . . .", { bar }));

export const sub = byTime(
  grounded(lane("sub")),
  grounded(roll),
  grounded(roar),
  askedLow,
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
);

const bedBar = "F#1 - - - | - - - - | - - - - | - - . .";
export const bed = open(
  byTime(
    Array.from({ length: 22 }, (_, index) => notes(bedBar, { bar: 40 + index })).flat(),
    Array.from({ length: 16 }, (_, index) => notes(bedBar, { bar: 168 + index })).flat(),
  ),
);
