import { at, byTime, hits, loosen, midi, within, type Hit, type Note } from "../../../common/src/index.ts";
import type { Chant, Stamp } from "./first.ts";
import { EMPTIED, END, groove, hook, HOOK_CHORDS, line, skank, SUNG_ALONE, tagged, walk, whoa, type Chord } from "./score.ts";

const join = (rows: readonly string[]): string => rows.join(" | ");
const span = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, index) => from + index);
const rest = "";

const AIR = [103, 111, 127, 143, 175] as const;
const isAir = (bar: number): boolean => AIR.some((air) => air === bar);

const TEACUPS = [
  "0:A5/1.6 3:A5/1.6 6:C6/3! 10:A5/3", "0:A5/1.6 3:A5/1.6 6:E6/3! 10:C6/3",
  "0:A5/1.6 3:A5/1.6 6:F#6/3! 10:D6/3", "0:A5/1.6 3:A5/1.6",
] as const;

export const teacups: Note[] = groove(byTime(line(65, join(TEACUPS), { vel: 0.8 }), line(69, join(TEACUPS.slice(0, 3)))));

export const wallHorns: Note[] = byTime(
  hook(64, "lead", "air"),
  hook(68, "lead", "air"),
  hook(64, "third", "air"),
  hook(68, "third", "air"),
);
export const wallChords: Note[] = byTime(
  skank(64, HOOK_CHORDS, { air: true }),
  skank(68, HOOK_CHORDS, { air: true }),
  skank(88, HOOK_CHORDS),
  skank(92, ["Esus"], { places: [0, 4, 8, 12] }),
);
export const wallBass: Note[] = byTime(
  walk(64, 0, "air"),
  walk(68, 1, "air"),
  line(
    72,
    join([
      "0:A1/3.2! 4:E2/3.2 8:A1/3.2 12:E2/2.8", "0:A1/3.2! 4:E2/3.2 8:A1/3.2 12:G1/2.8",
      "0:F1/3.2! 4:C2/3.2 8:F1/3.2 12:C2/2.8", "0:F1/3.2! 4:C2/3.2 8:F1/3.2 12:C2/2.8",
      "0:D2/3.2! 4:A1/3.2 8:D2/3.2 12:A1/2.8", "0:D2/3.2! 4:A1/3.2 8:D2/3.2 12:A1/2.8",
      "0:E2/3.2! 4:B1/3.2 8:E2/3.2 12:B1/2.8", "0:E2/3.2! 4:B1/3.2 8:E1/6h",
    ]),
  ),
  ...span(80, 87).map((bar) => line(bar, "0:A1/3.2! 4:A1/3.2 8:A1/3.2 12:E1/2.8")),
  line(87, "0:A1/3.2! 4:A1/3.2 8:A1/6h"),
  walk(88, 0, "go"),
  line(92, "0:E2/3.2! 4:E2/3.2 8:E1/3.2 12:E1/3"),
);
export const wallKit: Hit[] = groove(
  byTime(
    ...span(64, 72).map((bar) =>
      bar % 4 === 3
        ? tagged(bar, { kick: "X...x...X.X.....", snare: "....X.xxX......." })
        : tagged(bar, { kick: "X.......x.......", snare: "....X.......X...", semi: "..X...x...X...x." }),
    ),
    ...span(72, 88).map((bar) => tagged(bar, { kick: bar === 79 || bar === 87 ? "X...x...X......." : "X...x...X...x..." }, 0.9)),
    ...span(88, 92).map((bar) => tagged(bar, { kick: "X...X...X...X...", snare: "....X.......X...", semi: "..X...X...X...X." })),
    tagged(92, { kick: "X...X...X...X...", snare: "xxxxXXXXxxxxXXXX" }),
  ),
);

const TOWERS: ReadonlyArray<readonly [bar: number, stack: readonly string[]]> = [
  [72, ["A2", "E3", "G3", "C4", "E4", "G4", "B4", "D5"]],
  [74, ["F2", "C3", "A3", "C4", "E4", "G4", "A4", "C5"]],
  [76, ["D3", "A3", "C4", "F4", "A4", "C5", "E5", "G5"]],
  [78, ["E3", "B3", "D4", "E4", "A4", "B4", "D5", "E5"]],
];

export const towers: Note[] = TOWERS.flatMap(([bar, stack]) =>
  stack.map((name, floor): Note => ({ step: at(bar), len: (stack.length - floor) * 4 - 0.4, midi: midi(name), vel: 0.62 + floor * 0.02, tag: "hold" })),
);
export const stairs: Note[] = TOWERS.slice(0, 3).flatMap(([bar, stack]) =>
  stack.toReversed().flatMap((name, index): Note[] => [
    { step: at(bar, (index + 1) * 4 - 4), len: 1.8, midi: midi(name), vel: 0.86 },
    { step: at(bar, (index + 1) * 4 - 2), len: 1.5, midi: midi(name), vel: 0.5 },
  ]),
);
export const leaving: Hit[] = byTime(
  TOWERS.slice(0, 2).flatMap(([bar]) => span(0, 16).map((index): Hit => ({ step: at(bar, index * 2), vel: 0.95 - index * 0.045 }))),
  loosen(EMPTIED, { unit: 2 }),
);

const SWITCH: ReadonlyArray<readonly [step: number, len: number, major: boolean]> = [
  [at(80), 6, true],
  [at(81), 30, false],
  [at(83), 6, true],
  [at(83, 8), 6, false],
  [at(84), 6, true],
  [at(84, 8), 6, false],
  ...[0, 4, 8, 12].map((step, index) => [at(85, step), 3.4, index % 2 === 0] as const),
  ...[0, 2, 4, 6, 8, 10, 12, 14].map((step, index) => [at(86, step), 1.7, index % 2 === 0] as const),
  [at(87), 12, true],
];
export const fax: Note[] = SWITCH.map(([step, len, major]) => ({ step, len, midi: major ? 85 : 96, vel: major ? 0.9 : 0.8 }));
export const doubt: Note[] = SWITCH.flatMap(([step, len, major]) =>
  ["A2", "E3", "A3", major ? "C#4" : "C4", "E4"].map((name): Note => ({ step, len: Math.max(1.4, len - 0.3), midi: midi(name), vel: 0.6, tag: "hold" })),
);
export const bursts: Hit[] = [at(80, 8), at(81, 6), at(82, 10), at(83, 3), at(84, 3), at(84, 11), at(85, 6), at(86, 3), at(86, 10)].map((step) => ({ step, vel: 0.8, free: step % 2 !== 0 }));

const FOG = [
  "0:A2/5.4boo! 6:C#3/3.4lift! 10:A2/2.5stab 13:G2/2.4stab",
  "0:A2/2.4stab! 3:A2/2.4stab 6:E2/9.2fall!",
  "0:A2/5.4boo! 6:G3/3.4lift! 10:E3/2.5stab 13:C#3/2.4lift",
  "0:A2/2.2stab! 3:A2/2.2stab 6:A2/9.2settle!",
] as const;
const FOG_HIT = "0:A2/1.4stab! 6:C#3/3.4lift! 10:A2/2.5stab 13:G2/2.4stab";
const FOG_AIR = "0:A2/2.2stab! 3:A2/2.2stab 10:A3/2leap!";
const FOG_WALK = [
  "0:A2/3.2stab! 6:E3/3.3lift! 10:C#3/4.6fall", "0:F#2/3.2stab! 6:C#3/3.3lift! 10:A2/4.6fall",
  "0:G2/3.2stab! 6:E3/3.3lift! 10:C#3/4.6fall", "0:D3/3.2stab! 6:A3/3.3lift! 10:F#3/4.6fall",
] as const;

export const foghorn: Note[] = groove(
  byTime(
    line(96, join([FOG_HIT, FOG[1], FOG[2], FOG[3]])),
    line(100, join([FOG[0], FOG[1], FOG[2], FOG_AIR])),
    line(104, join(["0:A2/1.4stab! 6:C#3/3.5lift! 10:A2/4.6fall", rest, "0:A2/2.5stab! 3:A2/2.4stab 6:G3/3.5lift! 10:E3/5settle", rest])),
    line(108, join(["0:A2/2.5stab! 3:A2/2.4stab 6:C#3/3.5lift! 10:A2/4.6fall", rest, "0:G2/2.5stab! 3:G2/2.4stab 6:G3/9.2settle!", FOG_AIR])),
    line(124, join([FOG[0], FOG[1], FOG[2], FOG_AIR])),
    line(168, join(FOG_WALK)),
    line(172, join([FOG_WALK[0], FOG_WALK[1], FOG_WALK[2], "0:D3/2.2stab! 3:D3/2.2stab 10:A3/2leap!"])),
  ),
);

const CHORUS = [
  "0:A2/2.5walk! 3:A2/2.4walk 6:E3/3.5yoi! 10:C#3/2.5walk 13:A2/2.4walk",
  "0:F#2/2.5walk! 3:F#2/2.4walk 6:C#3/3.5yoi! 10:A2/2.5walk 13:C#3/2.4walk",
  "0:G2/2.5walk! 3:G2/2.4walk 6:E3/3.5yoi! 10:C#3/2.5walk 13:E3/2.4walk",
  "0:D3/2.5walk! 3:D3/2.4walk 6:A2/3.5trip! 10:F#2/2.5walk 13:E2/2.4walk",
] as const;
const STILLING = "0:D3/2.2slam! 3:D3/2.2slam 6:A2/9.2settle!";
const CHORUS_AIR = "0:D3/2.2slam! 3:D3/2.2slam 10:A4/2leap!";
const STRIDE = [
  "0:A2/3.2walk! 4:C#3/3walk 8:E3/3.2walk 12:C#3/2.8walk", "0:F#2/3.2walk! 4:A2/3walk 8:C#3/3.2walk 12:A2/2.8walk",
  "0:G2/3.2walk! 4:A2/3walk 8:C#3/3.2walk 12:E3/2.8walk", "0:D3/3.2walk! 4:A2/3walk 8:F#2/3.2walk 12:E2/2.8walk",
] as const;

export const growl: Note[] = groove(
  byTime(
    line(105, "0:A3/2.2slam! 3:A3/2.2slam 6:E4/3.5six! 10:C#4/4.6trip"),
    line(107, "0:A3/2.5yoi! 3:A3/2.4yoi 6:A3/3.6chop! 10:G4/2.6yoi 13:E4/2.4by"),
    line(109, "0:A3/2.2slam! 3:A3/2.2slam 6:E4/3.5six! 10:C#4/4.6trip"),
    line(128, join(CHORUS)),
    line(132, join([CHORUS[0], CHORUS[1], CHORUS[2], STILLING])),
    line(136, join(CHORUS)),
    line(140, join([CHORUS[0], CHORUS[1], CHORUS[2], CHORUS_AIR])),
    line(160, join(["0:A3/1.4slam! 4:C#3/3walk! 8:E3/3.2walk 12:C#3/2.8walk", STRIDE[1], STRIDE[2], STRIDE[3]])),
    line(164, join([STRIDE[0], STRIDE[1], STRIDE[2], STILLING])),
  ),
);

export type Phrase = { step: number; name: string; vel: number; cuts?: ReadonlyArray<readonly [to: number, from: number, len: number]> };
const STUTTER = [[0, 0, 1], [1, 0, 1], [2, 0, 1], [3, 3, 3], [6, 6, 1], [7, 6, 1], [8, 6, 2], [10, 10, 5]] as const;
const DOUBLE = [[0, 0, 2.8], [3, 3, 2.8], [6, 6, 2], [8, 6, 2], [10, 10, 2], [12, 10, 2], [14, 10, 1.6]] as const;
export const phrases: Phrase[] = [
  { step: at(112), name: "talk-1", vel: 1 },
  { step: at(114), name: "talk-3", vel: 1 },
  { step: at(116), name: "talk-1", vel: 1 },
  { step: at(118), name: "talk-3", vel: 1, cuts: DOUBLE },
  { step: at(120), name: "talk-1", vel: 1, cuts: STUTTER },
  { step: at(122), name: "talk-3", vel: 1, cuts: STUTTER },
];
const SPOKEN: Record<string, readonly [string, string, string, string]> = {
  "talk-1": ["A2", "A2", "C#3", "A2"],
  "talk-3": ["A2", "A2", "G3", "E3"],
};
export const talk: Note[] = phrases.flatMap(({ step, name, cuts }) => {
  const tune = SPOKEN[name]!;
  const plain = [[0, 0, 2.6], [3, 3, 2.6], [6, 6, 3.6], [10, 10, 4.6]] as const;
  return groove((cuts ?? plain).map(([to, from, len]): Note => ({ step: step + to, len: len * 0.94, midi: midi(tune[[0, 3, 6, 10].indexOf(from)]!), vel: 0.95 })));
});

const HOP = "0:A1/2.6! 3:A1/2.6 6:A1/3.5! 10:A1/4.8";
const HOP_LOW = "0:A1/2.6! 3:A1/2.6 6:E1/3.5! 10:A1/4.8";
const HOP_G = "0:A1/2.6! 3:A1/2.6 6:G1/3.5! 10:E1/4.8";
const HOP_AIR = "0:A1/2.4! 3:A1/2.4 10:A2/1.9rise!";
const SUB_CHORUS = [
  "0:A1/2.6! 3:A1/2.6 6:A1/3.6! 10:A1/4.8", "0:F#1/2.6! 3:F#1/2.6 6:F#1/3.6! 10:F#1/4.8",
  "0:G1/2.6! 3:G1/2.6 6:G1/3.6! 10:E1/4.8", "0:D2/2.6! 3:D2/2.6 6:A1/3.6! 10:F#1/4.8",
] as const;
const SUB_STRIDE = [
  "0:A1/5.5! 6:A1/3.6! 10:A1/4.8", "0:F#1/5.5! 6:F#1/3.6! 10:F#1/4.8",
  "0:G1/5.5! 6:G1/3.6! 10:G1/4.8", "0:D2/2.6! 3:D2/2.6 6:A1/3.6! 10:F#1/4.8",
] as const;
const SUB_STILL = "0:D2/2.4! 3:D2/2.4 6:A1/9.2settle!";
const DUCK = "0:D2/2.4! 3:D2/1.6!";
const LEAP = "0:D2/2.4! 3:D2/2.4 10:A2/1.9rise!";
const SUB_FOG = [
  "0:A1/5.5! 6:C#2/3.6! 10:A1/2.6 13:G1/2.5", "0:A1/2.6! 3:A1/2.6 6:E1/9.3!",
  "0:A1/5.5! 6:G1/3.6! 10:E1/2.6 13:C#2/2.5", "0:A1/2.4! 3:A1/2.4 6:A1/9.2settle!",
] as const;
const DUB = [
  "0:A1/5.2! 6:A1/1.6 8:C#2/2.7 11:E2/4", "0:F#1/5.2! 6:F#1/1.6 8:A1/2.7 11:C#2/4",
  "0:G1/5.2! 6:G1/1.6 8:B1/2.7 11:E2/4", "0:D2/5.2! 6:D2/1.6 8:A1/2.7 11:F#1/4",
] as const;

export const dubBass: Note[] = groove(
  byTime(
    line(144, join([DUB[0], DUB[1], DUB[2], "0:D2/5.2! 6:D2/1.6 8:A1/7settle!"])),
    line(148, join([DUB[0], DUB[1], DUB[2], "0:D2/1.6!"])),
    line(152, join(["0:A1/6!", "0:A1/3.3! 4:E2/3.3 8:C#2/3.3 12:A1/2.9", "0:F#1/6!", "0:F#1/3.3! 4:C#2/3.3 8:A1/3.3 12:F#1/2.9", "0:G1/6!", "0:G1/3.3! 4:E2/3.3 8:C#2/3.3 12:A1/2.9", "0:D2/3.2! 4:D2/3.2 8:D2/3.2 12:D2/2.9"])),
  ),
);
export const sub: Note[] = groove(
  byTime(
    line(95, DUCK),
    line(159, DUCK),
    line(96, join(SUB_FOG)),
    line(100, join([SUB_FOG[0], SUB_FOG[1], SUB_FOG[2], HOP_AIR])),
    line(104, join([HOP, HOP_LOW, HOP_G, HOP_LOW, HOP, HOP_LOW, "0:G1/2.6! 3:G1/2.6 6:G1/9.2settle!", HOP_AIR])),
    line(112, join([HOP, HOP_LOW, HOP_G, "0:D2/2.6! 3:D2/2.6 6:A1/3.5! 10:D2/4.8"])),
    line(116, join([HOP, HOP_LOW, HOP_G, SUB_STILL])),
    line(120, join([HOP, HOP_LOW, HOP_G, "0:D2/2.6! 3:D2/2.6 6:A1/3.5! 10:D2/4.8"])),
    line(124, join([SUB_FOG[0], SUB_FOG[1], SUB_FOG[2], HOP_AIR])),
    ...[128, 136].map((bar) => line(bar, join(SUB_CHORUS))),
    line(132, join([SUB_CHORUS[0], SUB_CHORUS[1], SUB_CHORUS[2], SUB_STILL])),
    line(140, join([SUB_CHORUS[0], SUB_CHORUS[1], SUB_CHORUS[2], LEAP])),
    ...[160, 168].map((bar) => line(bar, join(SUB_STRIDE))),
    line(164, join([SUB_STRIDE[0], SUB_STRIDE[1], SUB_STRIDE[2], SUB_STILL])),
    line(172, join([SUB_STRIDE[0], SUB_STRIDE[1], SUB_STRIDE[2], LEAP])),
    line(END, "0:A1/1.4drop!"),
  ),
);

const STAB_PICKUP: Record<"lead" | "second", readonly string[]> = {
  lead: [rest, "14:E5/1.3", rest, "4:F#4/1.4 6:A4/1.4 8:C#5/1.4 10:E5/4.4f!", rest, "14:C#5/1.3", rest, "10:A5/2l!"],
  second: [rest, "14:C#5/1.3", rest, "4:C#4/1.4 6:E4/1.4 8:A4/1.4 10:C#5/4.4f!", rest, "14:A4/1.3", rest, "10:E5/2l!"],
};
const FINAL: Record<"lead" | "second" | "third", string> = { lead: "0:E5/1.4!", second: "0:B4/1.4!", third: "0:A3/1.4! 0:E4/1.4!" };
const CROUCH: Record<"lead" | "second" | "third", string> = { lead: "0:A4/1.6c! 3:A4/1.6c!", second: "0:F#4/1.6c! 3:F#4/1.6c!", third: "0:A3/1.6c! 3:A3/1.6c!" };

export const lead: Note[] = byTime(
  groove(line(95, CROUCH.lead)),
  groove(line(96, join(STAB_PICKUP.lead))),
  groove(line(127, "10:A5/2l!")),
  ...[128, 132, 136].map((bar) => hook(bar, "lead", "go")),
  hook(140, "lead", "air"),
  groove(line(159, CROUCH.lead)),
  ...[160, 164, 168].map((bar) => hook(bar, "lead", "go")),
  hook(172, "lead", "air"),
  line(END, FINAL.lead),
);
export const second: Note[] = byTime(
  groove(line(95, CROUCH.second)),
  groove(line(96, join(STAB_PICKUP.second))),
  groove(line(127, "10:E5/2l!")),
  ...[128, 132, 136].map((bar) => hook(bar, "second", "go")),
  hook(140, "second", "air"),
  groove(line(159, CROUCH.second)),
  ...[160, 164, 168].map((bar) => hook(bar, "second", "go")),
  hook(172, "second", "air"),
  line(END, FINAL.second),
);
export const third: Note[] = byTime(
  groove(line(95, CROUCH.third)),
  hook(128, "third", "go"),
  hook(132, "third", "go"),
  whoa(136, 0, "go", { up: -12 }),
  hook(140, "third", "air"),
  groove(line(159, CROUCH.third)),
  whoa(160, 0, "go", { up: -12 }),
  whoa(164, 1, "go", { up: -12 }),
  hook(168, "third", "go"),
  hook(172, "third", "air"),
  line(END, FINAL.third),
);

const RISING = [113, 117, 121] as const;
const LEANING = [115, 119, 123] as const;
export const answer = (voice: "lead" | "second" | "third"): Note[] =>
  byTime(
    ...RISING.map((bar) => within(hook(bar - (bar === 121 && voice === "second" ? 0 : 1), voice, "go"), bar, bar + 1)),
    ...LEANING.map((bar) => within(hook(bar - 3, voice, "go"), bar, bar + 1)),
  );

export const solo: Note[] = byTime(
  line(144, join(["0:E4/7.4settle! 8:C#4/3.6 12:E4/3.6", "0:F#4/7.4settle 8:E4/3.6 12:C#4/3.6", "0:E4/7.4settle 8:C#4/3.6 12:B3/3.6", "0:D4/3.6 4:F#4/3.6 8:A4/7settle!"])),
  line(148, join(["0:C#5/7.4settle! 8:B4/3.6 12:A4/3.6", "0:F#4/7.4settle 8:A4/3.6 12:E4/3.6", "0:G4/3.6! 4:A4/3.6 8:E4/6settle"])),
);
export const dubSkank: Note[] = byTime(
  skank(144, HOOK_CHORDS, { places: [4, 12], len: 1.1 }),
  skank(148, ["A", "F#m", "A7"], { places: [4, 12], len: 1.1 }),
  ...(["A", "A", "F#m", "F#m", "A7", "A7"] satisfies Chord[]).map((chord, index) => skank(152 + index, [chord], { places: index % 2 === 0 ? [14] : [2, 6, 10, 14], len: 1, vel: 0.7 })),
  skank(158, ["D"], { places: [2, 6, 10, 14] }),
);

const DROP_CHORDS = ["A", "A", "A7", "A"] as const;
const TALK_CHORDS = ["A", "A", "A7", "D"] as const;
export const guitar: Note[] = byTime(
  ...[96, 100].map((bar) => skank(bar, DROP_CHORDS, { len: 0.75, vel: 0.9, places: [6, 14], air: bar === 100 })),
  ...[104, 108].map((bar) => skank(bar, DROP_CHORDS, { len: 0.75, vel: 0.95, air: bar === 108 })),
  ...span(112, 124).map((bar) => skank(bar, [TALK_CHORDS[bar % 4]!], { len: 0.75, vel: 0.95, places: bar % 2 === 0 ? [14] : [2, 6, 10, 14] })),
  skank(124, DROP_CHORDS, { len: 0.75, vel: 0.95, air: true }),
  ...[128, 132, 136].map((bar) => skank(bar, HOOK_CHORDS)),
  skank(140, HOOK_CHORDS, { air: true }),
  ...[160, 164, 168].map((bar) => skank(bar, HOOK_CHORDS)),
  skank(172, HOOK_CHORDS, { air: true }),
  line(END, "0:E4+A4+B4+E5/1.4!"),
);
export const piano: Note[] = guitar.filter((note) => note.step >= at(128));
const BUBBLE = [2, 3, 6, 7, 10, 11, 14, 15] as const;
export const organ: Note[] = groove(
  byTime(
    ...[104, 108].map((bar) => skank(bar, DROP_CHORDS, { places: BUBBLE, len: 0.7, vel: 0.9, air: bar === 108 })),
    ...span(112, 124).filter((bar) => bar % 2 === 1).map((bar) => skank(bar, [TALK_CHORDS[bar % 4]!], { places: BUBBLE, len: 0.7, vel: 0.9 })),
    ...[128, 132, 136, 140, 160, 164, 168, 172].map((bar) => skank(bar, HOOK_CHORDS, { places: BUBBLE, len: 0.7, vel: 0.9, air: bar === 140 || bar === 172 })),
  ),
).map((note) => (note.step % 4 > 2.5 ? { ...note, vel: note.vel * 0.7 } : note));

export const stamps: Stamp[] = [
  { step: at(64), vel: 1, people: 36000 },
  { step: at(68), vel: 0.9, people: 36000 },
  ...span(88, 93).flatMap((bar) => [0, 4, 8, 12].map((step): Stamp => ({ step: at(bar, step), vel: 0.5 + (bar - 88) * 0.07, people: bar < 90 ? 6000 : 36000 }))),
  { step: at(96), vel: 1, people: 36000 },
  ...span(96, 112).flatMap((bar) => (isAir(bar) ? [0, 4] : [0, 4, 8, 12]).map((step): Stamp => ({ step: at(bar, step), vel: 0.52, people: 6000 }))).filter((hit) => hit.step % 128 !== 0),
  { step: at(104), vel: 0.86, people: 36000 },
  { step: at(112), vel: 1, people: 36000 },
  { step: at(120), vel: 0.8, people: 6000 },
  { step: at(128), vel: 1, people: 36000 },
  { step: at(136), vel: 0.6, people: 6000 },
  { step: at(144), vel: 1, people: 36000 },
  { step: at(153), vel: 0.86, people: 6 },
  { step: at(155), vel: 0.9, people: 60 },
  { step: at(157), vel: 0.95, people: 600 },
  { step: at(160), vel: 1, people: 36000 },
  { step: at(168), vel: 0.7, people: 6000 },
  { step: at(END), vel: 1, people: 36000 },
];

export const returned: Stamp[] = [{ step: at(SUNG_ALONE + 1), vel: 1, people: 36000 }];
export const marching: Stamp[] = [4, 8, 12].map((step) => ({ step: at(SUNG_ALONE, step), vel: 0.6, people: 6000 }));

const EVERY_BEAT = ["X...X...X...X...", "X...X...X...X.x.", "X...X...X...X...", "X...X..xX...X..x"] as const;
const NIGHT_TWO = ["X.....X...X.....", "X.....X...X..x..", "X.....X...X.....", "X..X......X..x.."] as const;
const TWO_STEP = ["X.........X.....", "X.....x...X.....", "X.........X.....", "X..x......X..x.."] as const;
const full = [...span(96, 144), ...span(160, 176)];
const everyBeat = (bar: number): boolean => bar < 112 || bar >= 168;
const NIGHT_SNARE = ["....X.....x.X...", "....X..x..x.X...", "....X.....x.X...", "....X..x..x.X.xx"] as const;
const PUSHED = "..X...X..X..X.X.";
const ONE_NIGHT = "..x...x...x...x.";
const nightly = (bar: number): boolean => bar < 128 || bar >= 168 || bar % 2 === 1;
const struck = (bar: number): string => {
  if (isAir(bar)) return "....X...X.......";
  if (bar % 8 === 7) return "....X..x....X..x";
  return nightly(bar) ? (NIGHT_SNARE[bar % 4] ?? "") : "....X.......X...";
};
const ajar = (bar: number): string => {
  if (isAir(bar)) return "..x...x.........";
  if (bar >= 112 && bar < 124 && bar % 2 === 0) return "..x...........x.";
  return nightly(bar) ? PUSHED : ONE_NIGHT;
};
const steppy = (bar: number): string => ((everyBeat(bar) ? EVERY_BEAT : bar < 128 ? NIGHT_TWO : TWO_STEP)[bar % 4] ?? "");

export const kick: Hit[] = groove(
  byTime(
    ...span(88, 93).map((bar) => hits("X...X...X...X...", { bar, vel: 0.62 + (bar - 88) * 0.08 })),
    ...full.map((bar) => hits(isAir(bar) ? "X..x......X....." : steppy(bar), { bar })),
    ...span(144, 152).map((bar) => hits(bar % 2 === 0 ? "X.........x....." : "X.....x.........", { bar })),
    ...[152, 154].map((bar) => hits("X...............", { bar })),
    hits("X.......x.......", { bar: 153 }),
    hits("X.......x.x.....", { bar: 155 }),
    ...[156, 157].map((bar) => hits("X...X...X...X...", { bar, vel: 0.9 })),
    hits("X...X...X...X...", { bar: 158 }),
    ...[95, 159].map((bar) => hits("X..X............", { bar })),
    hits("X", { bar: END }),
  ),
);

export const snare: Hit[] = groove(
  byTime(
    ...[88, 89].map((bar) => hits("....x.......x...", { bar, vel: 0.8 })),
    hits("x...x...x...x...", { bar: 90, vel: 0.85 }),
    hits("x.x.x.x.x.x.x.x.", { bar: 91, vel: 0.85 }),
    hits("5566667777888899", { bar: 92 }),
    ...full.map((bar) => hits(struck(bar), { bar })),
    ...span(144, 156).map((bar) => hits("........X.......", { bar })),
    hits("....x.......x...", { bar: 156, vel: 0.95 }),
    hits("x...x...x...x...", { bar: 157, vel: 0.9 }),
    hits("5566667777888899", { bar: 158 }),
  ),
);

export const hat: Hit[] = groove(
  byTime(
    ...full.map((bar) => hits(isAir(bar) ? "x.oox.o.x......." : bar < 128 ? "xoxoxoxoxoxoxoxo" : bar % 2 === 0 ? "x.oox.o.x.oox.o." : "x.o.x.oox.o.x.oo", { bar, vel: 0.9 })),
    ...span(144, 152).map((bar) => hits(bar % 2 === 0 ? "x..ox.o.x..ox.oo" : "x.oox..ox.o.x.o.", { bar, vel: 0.72 })),
    ...span(153, 158).map((bar) => hits("x.o.x.o.x.o.x.o.", { bar, vel: 0.5 + (bar - 153) * 0.09 })),
  ),
);
export const open: Hit[] = byTime(
  ...full.map((bar) => hits(ajar(bar), { bar })),
  ...span(156, 158).map((bar) => hits("..x...x...x...x.", { bar, vel: 0.8 })),
);
export const ride: Hit[] = byTime(...full.map((bar) => hits(isAir(bar) ? "x...x..........." : "X.x.X.x.X.x.X.x.", { bar, vel: bar < 128 ? 0.85 : 1 })));
export const crash: Hit[] = byTime(...[88, 96, 104, 112, 120, 128, 136, 144, 160, 168, END].map((bar) => hits("X", { bar, vel: bar % 16 === 0 ? 1 : 0.85 })));
export const clap: Hit[] = byTime(
  ...[88, 89].map((bar) => hits("X...X...X...X...", { bar, vel: 0.85 })),
  ...[90, 91].map((bar) => hits("X.x.X.x.X.x.X.x.", { bar })),
  hits("xxxxxxxxxxxxxxxx", { bar: 92 }),
  ...full.filter((bar) => bar >= 112).map((bar) => hits(isAir(bar) ? "....X..........." : "....X.......X...", { bar })),
  ...[156, 157].map((bar) => hits("X...X...X...X...", { bar })),
  hits("X.x.X.x.X.x.X.x.", { bar: 158 }),
);

export const returnCrash: Hit[] = hits("X", { bar: SUNG_ALONE + 1 });

const LOOSE = ["..g....o.oo....o", ".o.....o.o.o..og", "..o....o.oo....o", ".o..o..o.o..oxxx"] as const;
export const band: Hit[] = groove(
  byTime(
    ...full.map((bar) => {
      if (isAir(bar)) return tagged(bar, { snare: "....X.ooxx......", ghost: "..o....o........", high: ".......x........", low: "........xX......", crash: "..........x....." }, 0.95);
      return tagged(bar, {
        snare: "....X.......X...",
        ghost: LOOSE[bar % 4] ?? "",
        semi: "..X...X...X...X.",
        closed: "xoxoxoxoxoxoxoxo",
        ...(bar >= 128 ? { tambourine: "..x...x...x...x.", ride: "X.x.X.x.X.x.X.x." } : { bell: "X...x...X...x..." }),
      });
    }),
    ...span(144, 152).map((bar) =>
      tagged(bar, {
        snare: "........X.......",
        click: bar % 2 === 0 ? "...x..x.......x." : "...x..x....x....",
        closed: "x.x.x.x.x.x.x.x.",
        semi: "......x.......x.",
        ...(bar % 4 === 3 ? { high: "............x...", middle: ".............x..", low: "..............x." } : {}),
      }),
    ),
    ...span(152, 158).map((bar) => tagged(bar, { snare: "........X.......", closed: "x.x.x.x.x.x.x.x.", ghost: bar % 2 === 1 ? "............oooo" : "" }, 0.9)),
    tagged(158, { snare: "ooxoooxoxxxxXXXX" }),
    ...[95, 159].map((bar) => tagged(bar, { low: "X..X............" })),
  ),
);

export const cups: Hit[] = groove(
  byTime(
    ...[65, 69].map((bar) => hits("X.xxo.o.o...g...", { bar })),
    ...[97, 113, 129, 145, 161].map((bar) => hits("X.xxo.o.o...g...", { bar, vel: 0.95 })),
    ...[153, 155, 157].map((bar, index) => hits("..x.o...........", { bar, vel: 0.4 + index * 0.2 })),
    hits("X.xxoxo.o.o..g..", { bar: END + 1 }),
  ),
);

export const chants: Chant[] = [
  { step: at(67, 10), name: "jump-all", vel: 1 },
  { step: at(71, 10), name: "jump-all", vel: 1 },
  { step: at(88), name: "whoa-b", vel: 1 },
  ...[90, 91, 92].flatMap((bar) => [0, 8].map((step) => ({ step: at(bar, step), name: "hey-all", vel: 0.7 + (bar - 90) * 0.1 }))),
  { step: at(92, 12), name: "hey-all", vel: 1 },
  ...AIR.map((bar) => ({ step: at(bar, 10), name: "jump-all", vel: 1 })),
  { step: at(99, 10), name: "hey-all", vel: 0.95 },
  { step: at(105, 14), name: "oi-all", vel: 0.85 },
  { step: at(107, 14), name: "oi-all", vel: 0.85 },
  { step: at(109, 14), name: "oi-all", vel: 0.85 },
  { step: at(113), name: "caused-reply", vel: 1 },
  { step: at(115), name: "everyone", vel: 1 },
  { step: at(117), name: "caused-reply", vel: 1 },
  { step: at(121), name: "everyone", vel: 1 },
  { step: at(123), name: "everyone", vel: 1 },
  ...[128, 132, 136, 140, 168, 172].flatMap((bar) => [
    { step: at(bar), name: bar === SUNG_ALONE ? "caused-alone" : "caused-1", vel: 1 },
    { step: at(bar + 1), name: "caused-2", vel: 1 },
    { step: at(bar + 2), name: "everyone-3", vel: 1 },
    ...(bar === 140 || bar === 172 ? [] : [{ step: at(bar + 3, 10), name: "hey-all", vel: 1 }]),
  ]),
  { step: at(152), name: "caused-6", vel: 0.8 },
  { step: at(154), name: "caused-60", vel: 0.85 },
  { step: at(156), name: "caused-600", vel: 0.95 },
  { step: at(158), name: "everyone", vel: 1 },
  { step: at(161), name: "whoa-a", vel: 1, skip: 16 },
  { step: at(164), name: "whoa-b", vel: 1 },
];
export { AIR };
