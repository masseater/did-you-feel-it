import { at, midi, type Note } from "../../../common/src/index.ts";
import { BRIDGE, CHANT, DROP1, DROP2, DROP3, LAST, PRE2, STEPS, STOP, VERSE2, WEEK1, WEEK2 } from "./form.ts";
import { chordAt } from "./harmony.ts";
import type { Style } from "./voice/diffsinger.ts";

export type Sung = {
  step: number;
  len: number;
  midi: number;
  text: string;
  word: string;
  kind: "note" | "hold" | "rest" | "breath";
  settles: boolean;
};

export type Role = "lead" | "low" | "high" | "call" | "crowd" | "choir";

export type Singing = { shift?: number; style?: Style };

export type Line = {
  id: string;
  bar: number;
  role: Role;
  cast: readonly Singing[];
  style: Style;
  notes: readonly Sung[];
};

type Mood = "street" | "sunday" | "near" | "room" | "open" | "wide" | "crowd" | "call" | "choir";

const MOODS: Record<Mood, Style> = {
  street: { tension: 10, breath: 4 },
  sunday: { tension: -22, breath: 34 },
  near: { tension: -14, breath: 26 },
  room: { tension: -10, breath: 20 },
  open: { tension: 26, breath: -4 },
  wide: { tension: 34, breath: -8 },
  crowd: { tension: 40, breath: -10, expr: 0.7 },
  call: { tension: -4, breath: 8, expr: 0.4 },
  choir: { tension: -8, breath: 14, expr: 0.6 },
};

const CLEAR = { s: 1.3, n: 1.7, z: 1.2 };
const CLEARER = { s: 1.3, n: 1, d: 1.4, w: 1.7, z: 1.5 };
const SETTLE_LEN = 6;
const SETTLE_END = 4;

const parse = (bar: number, score: string): Sung[] => {
  let step = at(bar);
  let pitch = 60;
  const sung = score
    .split(/[\s|]+/u)
    .filter((token) => token !== "")
    .map((token): Sung => {
      const [word = "", ...rest] = token.split("/");
      let len = 2;
      for (const part of rest) {
        if (/^[\d.]+$/u.test(part)) len = Number(part);
        else pitch = midi(part);
      }
      const [shown = "", said = shown] = word.split("=");
      const kind = said === "_" ? "rest" : said === "<" ? "breath" : said === "-" ? "hold" : "note";
      const made: Sung = { step, len, midi: pitch, text: said, word: shown, kind, settles: false };
      step += len;
      return made;
    });
  return sung.map((note, index) => {
    const after = sung[index + 1];
    const ends = after === undefined || after.kind === "rest" || after.kind === "breath";
    const long = note.len >= SETTLE_LEN || (ends && note.len >= SETTLE_END);
    return { ...note, settles: long && (note.kind === "note" || note.kind === "hold") };
  });
};

const line = (
  id: string,
  bar: number,
  mood: Mood,
  score: string,
  options: { takes?: number; cast?: readonly Singing[]; role?: Role; style?: Style } = {},
): Line => ({
  id,
  bar,
  role: options.role ?? "lead",
  cast: options.cast ?? Array.from({ length: options.takes ?? 1 }, () => ({})),
  style: { ...MOODS[mood], ...(score.includes("Sun/") ? { consonants: CLEAR } : {}), ...options.style },
  notes: parse(bar, score),
});

const DAYS = [
  ["げ/2", "つ/3"],
  ["か/4"],
  ["す/2", "い/3"],
  ["も/2", "く/3"],
  ["き/2", "ん/3"],
  ["ど/4"],
  ["に/2", "ち/3"],
] as const;

const call = (id: string, bar: number, day: number, wait = 0): Line =>
  line(
    id,
    bar,
    "call",
    (wait === 0 ? "" : "_/" + String(wait) + " ") + (DAYS[day] ?? []).map((mora, index) => (index === 0 ? mora.replace("/", "/Bb3/") : mora)).join(" "),
    { role: "call" },
  );

const HOOK = "And/Bb4/4 ev/4 ry/4 day/4 | is/4 Sun/Eb5/6 day/C5/4 </2";
const HOOK_UP = "And/Bb4/4 ev/4 ry/4 day/4 | is/4 Sun/F5/6 day/Eb5/4 </2";
const HOOK_BARE = "And/Eb4/4 ev/4 ry/4 day/4 | is/4 Sun/Ab4/6 day/Ab4/5 _/1";
const HOOK_LOW = "And/G4/4 ev/4 ry/4 day/4 | is/4 Sun/C5/6 day/G4/5 _/1";
const HOOK_UP_LOW = "And/G4/4 ev/4 ry/4 day/4 | is/4 Sun/C5/6 day/C5/5 _/1";
const HOOK_HIGH = "And/Eb5/4 ev/4 ry/4 day/4 | is/4 Sun/G5/6 day/Eb5/5 _/1";
const was = (hook: string): string => hook.replace("is/4", "was/4");

type Harmony = readonly [first: string, second: string, third: string];
const BEFORE_HOME: Harmony = [HOOK_BARE, HOOK_LOW, HOOK_UP_LOW];
const AFTER_HOME: Harmony = [HOOK_LOW, HOOK_LOW, HOOK_UP_LOW];
const BY_DAY: Harmony = [
  "And/G4/4 ev/4 ry/4 day/4 | was/F4/4 Sun/C5/6 day/Ab4/5 _/1",
  "And/F4/4 ev/4 ry/4 day/4 | was/G4/4 Sun/C5/6 day/Ab4/5 _/1",
  "And/F4/4 ev/4 ry/4 day/4 | was/G4/4 Sun/C5/6 day/C5/5 _/1",
];
const BY_DAY_HIGH: Harmony = [
  "And/Eb5/4 ev/4 ry/4 day/4 | was/4 Sun/Ab5/6 day/F5/5 _/1",
  "And/Eb5/4 ev/4 ry/4 day/4 | was/4 Sun/G5/6 day/Eb5/5 _/1",
  "And/Eb5/4 ev/4 ry/4 day/4 | was/4 Sun/Ab5/6 day/G5/5 _/1",
];

const WEEKEND = ["じ/Bb4/4 め/4 ん/4 が/4 | ね/4 む/Eb5/6 る/C5/5 _/1", "じ/Eb4/4 め/4 ん/4 が/4 | ね/4 む/Ab4/6 る/Ab4/5 _/1"] as const;
const AGAIN = ["ま/Bb4/4 た/4 ら/4 い/4 | しゅ/4 -/Eb5/6 ね/C5/5 _/1", "ま/Eb4/4 た/4 ら/4 い/4 | しゅ/4 -/Ab4/6 ね/Ab4/5 _/1"] as const;

const SNEAKER = "き/Eb4 み/Bb4 の ス ニ/C5/4 カ/Bb4 ー=-/Ab4";
const TWO_AT_A_TIME = "に/Eb4 だ/Ab4 ん/F4 と/Bb4 ば/Ab4 し/C5 で/Bb4 <";
const RUN_UP = "か/Eb4 け/F4 あ/Ab4 が/Bb4 る/C5 お/Eb5 と <";
const MY_DOOR = "ぼ/F4 く/Ab4 の ド/C5 ア/Bb4 の/Ab4 ま/Bb4 え/Ab4";

const CITY_WEEK = [
  "か/Eb4 い/Bb4 さ つ を ぬ/F4 け/Ab4 る/Bb4",
  "か/Eb4 い/Ab4 だ ん を お/F4 り/Ab4 る/F4",
  "しゃ/Eb4 り/Bb4 ん が う/Ab4 た/C5 う <",
  "は/F4 し/C5 が/Ab4 ふ る/Bb4 え る/Ab4 <",
  "か/F4 ん/Bb4 せ い が は/C5 ね/D5 る/Bb4/1 </1",
].join(" | ");
const WALKING_WEEK = [
  "ぼ/Eb4 く/Bb4 ら は=わ あ/F4 る/Ab4 く/F4 <",
  "あ/Eb4 る/Ab4 い て ゆ/F4 ら/Ab4 す <",
  "だ/Eb4 れ/Bb4 も き/Ab4 づ/C5 か な/Bb4 い/Ab4",
  "は/F4 り/C5 だ/Ab4 け し/Bb4/4 って る/Ab4",
  "ほ/F4 し/Bb4 が ふ る/C5 え て/D5 る/Bb4/1 </1",
].join(" | ");
const NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;

const intro: Line[] = Array.from({ length: 14 }, (_, day) => call("call" + String(day).padStart(2, "0"), day, day % 7));

const verse1: Line[] = [
  line("v1a", 14, "street", CITY_WEEK, { takes: 3 }),
  line("v1b", 19, "sunday", WEEKEND[0], { takes: 2 }),
  line("v2a", 21, "street", WALKING_WEEK, { takes: 3 }),
  line("v2b", 26, "sunday", WEEKEND[0], { takes: 2 }),
  line("v2l", 26, "sunday", WEEKEND[1], { role: "low" }),
  line(
    "v3a",
    28,
    "street",
    [SNEAKER, TWO_AT_A_TIME, RUN_UP, MY_DOOR, "と/F4 ま/Bb4 る お/C5 と/Eb5 が/D5 す/C5 る/Bb4/1 </1"].join(" | "),
    { takes: 3 },
  ),
  line("v3b", 33, "sunday", AGAIN[0], { takes: 2 }),
  line("v3l", 33, "sunday", AGAIN[1], { role: "low" }),
];

const pre1: Line[] = [
  line(
    "p1",
    STOP,
    "near",
    [
      "_ げ/F4 つ/Bb4 よ う/Ab4 が/F4/4 _",
      "こ/Ab4 な/F4 か/C4/4 った/D4/6 <",
      "か/Eb4 よ/Ab4 う も/F4/6 _/4",
      "こ/Ab4 な/F4 か/Bb3/4 った/C4/6 <",
    ].join(" | "),
    { takes: 3 },
  ),
  line(
    "p2",
    STOP + 4,
    "near",
    ["す/Eb4 い/Bb4 よ う/Ab4 も/Eb4/6 _", "も/F4 く/Bb4 よ う/Ab4 も/F4/6 <", "き/Ab4 ん/C5 よ う/Bb4 も/C5/7 _/1"].join(" | "),
    { takes: 3 },
  ),
  ...Array.from({ length: 6 }, (_, index) => call("sun" + String(index), STOP + index, 6, 11)),
];

const PUNCH_A = "こ/Ab4 の し ず/Bb4 け/C5 さ/Bb4 の/Ab4/4 | は/G4 ん/Bb4 ぶ/C5 ん/Bb4 は=わ/6 <";
const PUNCH_B = "き/Eb5 み の/F5/4 あ/Eb5 し/Cb5 お/Bb4 と/Ab4 | だ/Ab4/4 った/G4/10 _";
const PUNCH_B_LOW = "き/Cb5 み の/4 あ し/Ab4 お/F4 と/Eb4 | だ/Eb4/4 った/10 _";

const chorusOf = (
  id: string,
  bar: number,
  mood: Mood,
  words: readonly [string, string, string],
  options: { low: Harmony; high?: Harmony; past?: boolean; punch?: readonly [string, string, string] },
): Line[] => {
  const said = (hook: string): string => (options.past === true ? was(hook) : hook);
  const [first, second, third] = options.punch ?? [PUNCH_A, PUNCH_B, PUNCH_B_LOW];
  const three = { takes: 3 };
  const hooks = [HOOK, HOOK, HOOK_UP].flatMap((hook, index) => {
    const start = bar + index * 4;
    const name = id + "ace"[index]!;
    return [
      line(name, start, mood, said(hook), options.past === true || index === 2 ? { ...three, style: { consonants: CLEARER } } : three),
      line(name + "L", start, mood, options.low[index]!, { role: "low", takes: 2 }),
      ...(options.high === undefined ? [] : [line(name + "H", start, mood, options.high[index]!, { role: "high", takes: 2 })]),
      line(id + "bdf"[index]!, start + 2, mood, words[index]!, three),
    ];
  });
  return [
    ...hooks,
    line(id + "g", bar + 12, mood, first, three),
    line(id + "h", bar + 14, mood, second, three),
    line(id + "hL", bar + 14, mood, third, { role: "low", takes: 2 }),
  ];
};

const chorus1 = chorusOf(
  "c1",
  DROP1,
  "open",
  [
    "へ/G4/4 や/Bb4 で/G4/4 み/Ab4 み/C5 を/Bb4 | す/Ab4 ま/C5 し/Ab4 て/G4 る/F4/6 <",
    "と/G4/4 け/Bb4 い/G4/4 だ/Ab4 け/C5 が/Bb4 | あ/Ab4 る/C5 い/Bb4 て/Ab4 る/Bb4/6 <",
    "と/Bb4/4 お/D5 い/Bb4/4 お/C5 と/Eb5 が/D5 | ち/C5 か/Eb5 く/D5 な/C5 る/D5/6 <",
  ],
  { low: BEFORE_HOME },
);

const verse2: Line[] = [
  line("g1", VERSE2, "room", "れ/D4 い/G4 ぞ う こ/D4/4 が/4 | う/D4 た/G4/4 って/4 る/F4/4 <", { takes: 3 }),
  line("g2", VERSE2 + 2, "room", "て/C4 ん/Eb4 じょ/G4 う を/F4/4 _/4 | は/Eb4 だ/G4 し が わ/F4 た/Eb4 る/D4/4", { takes: 3 }),
  line("g3", VERSE2 + 4, "room", "と/C4 な/Eb4/4 り の/4 _/4 | ピ/G4 ア/Bb4/4 ノ は=わ/G4/6 <", { takes: 3 }),
  line("g4", VERSE2 + 6, "room", "お/F4 な/Bb4 じ と こ/C5 ろ で/Bb4 _ | つ/F4 ま/Ab4 _ つ/F4 ま/Ab4 ず/Bb4 く/F4/4", { takes: 3 }),
  line("g5", VERSE2 + 8, "near", "や/D4 か/G4 ん が な/Bb4/4 る/F4/4 | ま/F4 え/D4/4 の/8 <", { takes: 3 }),
  line("g6", VERSE2 + 10, "near", "し/Eb4 ず/G4 け さ/F4 を/Eb4/4 _/4 | き/Eb4 い/G4 て/F4/4 る/D4/6 <", { takes: 3 }),
  line("g7", VERSE2 + 12, "near", "と/F4 お/Ab4 い う/G4 み/Ab4 の/F4/4 _ | そ/C5 こ/Bb4 の/Ab4/8 </4", { takes: 3 }),
  line("g8", VERSE2 + 14, "near", "ゆ/Eb4 れ/Ab4 が ひ/F4 る/Ab4 ま に/Bb4/4 | と/Bb4 ど/C5 く/Bb4/8 </4", { takes: 3 }),
];

const pre2: Line[] = [
  line(
    "q1",
    PRE2,
    "near",
    [
      "ず/F4 っと/Bb4/4 な って/Ab4/4 た/F4/4",
      "ん/F4 だ/C4/4 ね/D4/8 <",
      "き/Eb4 こ/Ab4 え な か/F4/4 った/4",
      "だ/Ab4 け/Bb3/4 で/C4/8 <",
    ].join(" | "),
    { takes: 3 },
  ),
  line(
    "q2",
    PRE2 + 4,
    "near",
    ["ず/Eb4 っと/Bb4/4 そ こ/Ab4/4 に/Eb4/4", "い/F4 た/Bb4 ん だ/Ab4 ね/F4/6 <", "い/Ab4 た/C5 ん だ/Bb4 ね/C5/7 _/1"].join(" | "),
    { takes: 3 },
  ),
];

const chorus2 = chorusOf(
  "c2",
  DROP2,
  "open",
  [
    "き/G4/4 み/Bb4 も/G4/4 ま/Ab4 ど/C5 を/Bb4 | あ/Ab4 け/C5 て/Ab4 い/G4 る/F4/6 <",
    "か/G4/4 べ/Bb4 の/G4/4 む/Ab4 こ/C5 う/Bb4 | わ/Ab4 ら/C5/4 って/Ab4 る/Bb4/6 <",
    "ち/Bb4/4 きゅ/D5 う/Bb4/4 ひ/C5 と/Eb5 つ/D5 | な/C5/4 って/D5 い/C5 る/D5/6 <",
  ],
  { low: AFTER_HOME },
);

const bridge: Line[] = [
  line("b1", BRIDGE + 2, "near", "ゆ/Bb4/4 れ/4 て/4 い/4 | た/4 の/Eb5/6 は=わ/C5/5 _/1", { takes: 3 }),
  line("b2", BRIDGE + 6, "near", "じ/Bb4/4 め/4 ん/4 じゃ/4 | な/4 く/Eb5/6 て/Cb5/5 _/1", { takes: 3 }),
  line("b3", BRIDGE + 10, "near", "ぼ/Bb4/4 く/4 ら/4 の/4 | ほ/4 う/Eb5/10 < | だ/Ab4/4 った/G4/12", { takes: 3 }),
];

const steps: Line[] = [
  line("s1", STEPS, "near", "い/F4/4 っぽ/Bb4/8 _/4", { takes: 3, style: { consonants: { cl: 1.3, p: 2.2 } } }),
  line("s2", STEPS + 2, "near", "に/F4/4 ほ/C5/8 _/4", { takes: 2, style: { consonants: { h: 1.2 } } }),
  line("s3", STEPS + 4, "room", "さ/F4 ん/Ab4 ぽ/D5/8 _/4", { takes: 2, style: { consonants: { p: 1.5 } } }),
  line("s4", STEPS + 6, "open", "き/Bb4 み が あ/Ab4 る/Bb4 き だ/C5/4 | す/D5/12 _/4", { takes: 3 }),
];

const chorus3 = chorusOf(
  "c3",
  DROP3,
  "wide",
  [
    "ま/G4/4 ち/Bb4 が/G4/4 く/Ab4 つ/C5 を/Bb4 | は/Ab4 い/C5 て/Ab4 い/G4 る/F4/6 <",
    "み/G4/4 ち/Bb4 が/G4/4 み/Ab4 ん/C5 な/Bb4 | う/Ab4 た/C5 い/Bb4 だ/Ab4 す/Bb4/6 <",
    "ぼ/Bb4/4 く/D5 は=わ/Bb4/4 み/C5 み/Eb5 を/D5 | わ/C5 す/Eb5 れ/D5 な/C5 い/D5/6 <",
  ],
  {
    low: BY_DAY,
    high: BY_DAY_HIGH,
    past: true,
    punch: [
      "こ/Ab4 の さ わ/Bb4 が/C5 し/Bb4 さ/Ab4 の | ど/G4 こ/Bb4 か/C5 に/Bb4/8 <",
      "き/Eb5 み の/F5/4 あ/Eb5 し/Cb5 お/Bb4 と/Ab4 | が/Ab4 あ/4 る/G4/8 _",
      "き/Cb5 み の/4 あ し/Ab4 お/F4 と/Eb4 | が/Eb4 あ/4 る/8 _",
    ],
  },
);

const CROWD: readonly Singing[] = [
  {},
  { shift: -12, style: { gender: 45, tension: 30 } },
  { style: { gender: -22, tension: 20 } },
  { shift: -12, style: { gender: 28, tension: 45, breath: 6 } },
];
const chantBar = (friday: boolean): string =>
  "げ/Bb4/1 つ/1 か す/1 い/1 も/1 く/1 き/1 ん/1 ど/Eb5/2 _/1 に/" + (friday ? "D5" : "C5") + "/1 ち/1 _/1";
const chant = (id: string, bar: number, count: number): Line =>
  line(id, bar, "crowd", Array.from({ length: count }, (_, index) => chantBar((bar + index) % 7 === 4)).join(" | "), { role: "crowd", cast: CROWD });

const weeks: Line[] = [
  chant("k0", CHANT, 3),
  line("w0", CHANT + 3, "sunday", was(HOOK), { takes: 3 }),
  line("w0L", CHANT + 3, "sunday", was(HOOK_BARE), { role: "low" }),
  chant("k1", WEEK1, 5),
  line("x1", WEEK1, "wide", CITY_WEEK, { takes: 3 }),
  line("w1", WEEK1 + 5, "open", was(HOOK), { takes: 3, style: { consonants: CLEARER } }),
  line("w1L", WEEK1 + 5, "open", was(HOOK_BARE), { role: "low", takes: 2 }),
  line("w1H", WEEK1 + 5, "open", was(HOOK_HIGH), { role: "high", takes: 2 }),
  chant("k2", WEEK2, 5),
  line("x2", WEEK2, "wide", WALKING_WEEK, { takes: 3 }),
  line("w2", WEEK2 + 5, "sunday", AGAIN[0], { takes: 3 }),
  line("w2L", WEEK2 + 5, "sunday", AGAIN[1], { role: "low" }),
  line("z1", LAST, "street", [SNEAKER, TWO_AT_A_TIME, RUN_UP, MY_DOOR].join(" | "), { takes: 3 }),
];

const singers: readonly Line[] = [...chorus2, ...bridge, ...chorus3, ...weeks].filter((item) => item.role !== "crowd");
const sungIn = (bar: number): number[] =>
  singers.flatMap((item) => item.notes.filter((note) => note.kind !== "rest" && note.kind !== "breath" && note.step + note.len > at(bar) && note.step < at(bar + 1)).map((note) => note.midi));
const rubs = (pitch: number, others: readonly number[]): boolean => others.some((other) => Math.abs(other - pitch) % 12 === 1);

const choirPitch = (bar: number, voice: number): number => {
  const { low, mid } = chordAt(bar);
  const own = (mid[voice] ?? mid.at(-1) ?? 60) + 12;
  const others = sungIn(bar);
  const classes = new Set([...low, ...mid].map((pitch) => pitch % 12));
  const near = [0, -1, -2, -3, -4, -5, 1, 2, 3, 4, 5, -6, 6, -7].map((step) => own + step);
  return near.find((pitch) => classes.has(pitch % 12) && !rubs(pitch, others)) ?? own;
};

const choir = (id: string, from: number, bars: number, vowel: string): Line[] =>
  [0, 1, 2].map((voice) => {
    const pitches = Array.from({ length: bars }, (_, index) => choirPitch(from + index, voice));
    const tokens = pitches.map((pitch, index) => {
      const opens = index % 4 === 0;
      const closes = index % 4 === 3 || index === bars - 1;
      const name = NAMES[pitch % 12]! + String(Math.floor(pitch / 12) - 1);
      return (opens ? vowel : "-") + "/" + name + "/" + (closes ? "14 </2" : "16");
    });
    return line(id + "ABC"[voice]!, from, "choir", tokens.join(" "), { role: "choir", takes: 2 });
  });

const choirs: Line[] = [
  ...choir("u2", DROP2 + 4, 8, "う"),
  ...choir("u3", BRIDGE + 6, 4, "う"),
  ...choir("o3", DROP3, 12, "あ"),
  ...choir("o4", WEEK1, 5, "あ"),
  ...choir("o5", WEEK2, 5, "あ"),
];

export const lines: readonly Line[] = [
  ...intro,
  ...verse1,
  ...pre1,
  ...chorus1,
  ...verse2,
  ...pre2,
  ...chorus2,
  ...bridge,
  ...steps,
  ...chorus3,
  ...weeks,
  ...choirs,
];

export const sungNotes = (roles: readonly Role[]): Note[] =>
  lines
    .filter((item) => roles.includes(item.role))
    .flatMap((item) =>
      item.notes
        .filter((note) => note.kind === "note" || note.kind === "hold")
        .map((note) => ({ step: note.step, len: note.len, midi: note.midi, vel: 0.8, tag: note.word, free: true })),
    )
    .sort((first, second) => first.step - second.step);
