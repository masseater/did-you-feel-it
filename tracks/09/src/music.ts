import { ask, byTime, knockAt, loosen, sections, type Hit, type Note } from "../../../common/src/index.ts";
import { layHits, layNotes } from "./lay.ts";
import { breath, createWarp, CYCLE_BARS, steadyAt, switching } from "./warp.ts";

export const TRACK = 9;
export const BPM = 2880 / 17;

export const CYCLES = [
  { name: "call", sway: breath(0, 0.4) },
  { name: "one answers", sway: breath(0, 0.65) },
  { name: "gathering", sway: breath(0.1, 1) },
  { name: "drop 1", sway: breath(0, 0.5) },
  { name: "box zither", sway: breath(0, 0.7) },
  { name: "open chords", sway: breath(0, 0.6) },
  { name: "trading fours", sway: breath(0, 1) },
  { name: "the record", sway: steadyAt(0) },
  { name: "lament", sway: steadyAt(1) },
  { name: "halving", sway: (turn: number) => 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, turn * 1.2)) },
  { name: "drop 2", sway: breath(0.3, 1) },
  { name: "two and three", sway: switching([0, 1, 0, 1]) },
  { name: "lament, loud", sway: breath(0.5, 1) },
  { name: "two riffs", sway: breath(0, 1) },
  { name: "everyone", sway: breath(0, 1) },
  { name: "hands only", sway: breath(0, 1) },
  { name: "one again", sway: breath(0, 0.4) },
] as const;

const C = {
  call: 0, one: 1, gather: 2, drop1: 3, zither: 4, open: 5, trade: 6, record: 7, lament: 8, halve: 9, drop2: 10, switch: 11, loud: 12, both: 13, all: 14, hands: 15, again: 16,
} as const;

export const plan = sections(CYCLES.map(({ name }) => [name, CYCLE_BARS] as const));
export const { bend, move, swayAt } = createWarp(CYCLES.map(({ sway }) => sway));

export const barOf = (cycle: number, bar = 0): number => cycle * CYCLE_BARS + bar;
export const barStep = (cycle: number, bar: number, step = 0): number => barOf(cycle, bar) * 16 + step;

export const DROPS = [barOf(C.drop1), barOf(C.drop2)] as const;
export const HEADS = [barOf(C.drop1), barOf(C.open), barOf(C.drop2), barOf(C.loud), barOf(C.all)] as const;

const settleLong = (notes: readonly Note[], from: number): Note[] => notes.map((note) => (note.len >= from && note.tag === undefined ? { ...note, tag: "settle" } : note));

const RIFF: Record<string, string> = {
  a1: "Bb1! - . Db2 - . Eb2 - ~F2! - . Eb2 - . Db2 -",
  a0: "Bb1! . . . . . Eb2 - ~F2! - . Eb2 - . Db2 -",
  a2: "Bb1! - . Ab1 - . Bb1! - - - - . . . Ab1 -",
  a4: "Bb1! - . Ab1 - . Bb1! - - - - . . . Db2 -",
  b1: "Eb2! - . Gb2 - . Ab2 - ~Bb2! - . Ab2 - . Gb2 -",
  b2: "Eb2! - . Db2 - . Eb2! - - - - . . . Db2 -",
  c1: "Gb1! - . Bb1 - . Db2 - ~Eb2! - . Db2 - . Bb1 -",
  c2: "F1! - . A1 - . C2! - - - - . . . A1 -",
  d1: "Bb1! - . Db2 - . Eb2 - ~F2! - . Ab2 - . F2 -",
  h1: "Bb1! - . Bb2 . . Ab2 - ~F2 - . Eb2 - . Db2 -",
  long: "Bb1! - - - - - - - - - . . . . . .",
  w1: "Bb1! - - - - - - - - - - - . . . .",
  w2: "Ab1! - - - - - - - - - - - . . . .",
  w3: "F1! - - - - - - - - - - - . . . .",
  longVI: "Gb1! - - - - - - - - - - - . . . .",
  longV: "F1! - - - - - - - - - - - . . . .",
  one: "Bb1! - . . . . . . . . . . . . . .",
  halfway: "Bb1! - . Db2 - . Bb1! - . . . . . . . .",
  o0: "Bb1! . . . . . . . . . Bb1 - - . Ab1 -",
  o1: "Bb1! - - - - . . . . . Bb1 - - . Ab1 -",
  o2: "Bb1! - - - - . . . . . F1 - - . Db2 -",
  o3: "Bb1! - - - - . . . . . F1 - - . Ab1 -",
  p1: "Eb2! - - - - . . . . . Eb2 - - . Gb2 -",
  p2: "Eb2! - - - - . . . . . Bb1 - - . Db2 -",
  q1: "Gb1! - - - - . . . . . Gb1 - - . Eb2 -",
  q2: "F1! - - - - . . . . . F1 - - . A1 -",
  k: "Ab1 . Ab1 . Ab1 . Ab1 . A1 . A1 . A1 . A1! .",
};

const TURN = [46, 44, 41, 39, 37, 34] as const;
const unravel = (cycle: number, vel = 1): Note[] => {
  const hits = loosen(barOf(cycle, 12), { vel });
  return hits.map((hit, index) => {
    const following = hits[index + 1]?.step ?? hit.step + 4;
    return { step: hit.step, len: (following - hit.step) * 0.88, midi: TURN[index]!, vel: hit.vel, tag: "loosen" };
  });
};

const ARPEGGIO = [0, 3, 5, 8, 11, 13] as const;
const LAMENT = [
  { root: 30, third: 4 },
  { root: 32, third: 4 },
  { root: 29, third: 3 },
  { root: 34, third: 3 },
  { root: 27, third: 3 },
  { root: 29, third: 4 },
] as const;

const arpeggios = (cycle: number, vel: number): Note[] =>
  LAMENT.flatMap(({ root, third }, order) =>
    [0, 1].flatMap((half) => {
      const upper = half === 0 ? 14 : 12 + third;
      return [0, 7, upper, 12, upper, 7].map((interval, index): Note => {
        const step = ARPEGGIO[index]!;
        const next = ARPEGGIO[index + 1] ?? 16;
        return { step: barStep(cycle, order * 2 + half, step), len: next - step - 0.25, midi: root + interval, vel: vel * (index === 0 ? 1 : index === 3 ? 0.85 : 0.72) };
      });
    }),
  );

export const riff: Note[] = settleLong(
  [
    ...layNotes(RIFF, C.call, "a1 a2 a1 a4 b1 b2 a1 a2 c1 c2 long", { vel: 0.94 }),
    ...layNotes(RIFF, C.one, "a1 a2 a1 a4 b1 b2 a1 a2 c1 c2 d1 halfway", { vel: 0.96 }),
    ...layNotes(RIFF, C.gather, "a1 a2 a1 a4 b1 b2 a1 a2 longVI longV k"),
    ...layNotes(RIFF, C.drop1, "a0 a2 a1 a4 b1 b2 a1 a2 c1 c2 d1"),
    ...unravel(C.drop1),
    ...layNotes(RIFF, C.zither, "h1 a2 h1 a4 b1 b2 h1 a2 c1 c2 h1 one"),
    ...layNotes(RIFF, C.open, "o0 o2 o1 o3 p1 p2 o1 o3 q1 q2 o1 one"),
    ...layNotes(RIFF, C.trade, "one _ one _ b1 b2 a1 a2 c1 c2 d1 one"),
    ...layNotes(RIFF, C.record, "w1 w1 w1 _ w2 w2 w2 _ w3 w3 w3 w3", { vel: 0.72 }),
    ...arpeggios(C.lament, 0.9),
    ...layNotes(RIFF, C.both, "a1 a2 a1 a4 b1 b2 a1 a2 c1 c2 d1"),
    ...unravel(C.both),
    ...layNotes(RIFF, C.all, "a0 a2 h1 a2 b1 b2 h1 a2 c1 c2"),
    ...layNotes(RIFF, C.hands, "a1 a2 a1 a4 b1 b2 a1 a2 c1 c2 d1 halfway", { vel: 0.94 }),
    ...layNotes(RIFF, C.again, "a1 a2 a1 a4 b1 b2 a1 a2 long", { vel: 0.9 }),
  ].toSorted((first, second) => first.step - second.step),
  4.5,
);

const SUB: Record<string, string> = {
  a0: "Bb1! . . . . . Eb2 - ~F2 - - Eb2 - . Db2 -",
  a1: "Bb1! - - Db2 - . Eb2 - ~F2 - - Eb2 - . Db2 -",
  a2: "Bb1! - - Ab1 - . Bb1! - - - - - . . Ab1 -",
  a4: "Bb1! - - Ab1 - . Bb1! - - - - - . . Db2 -",
  b1: "Eb1! - - Gb1 - . Ab1 - ~Bb1 - - Ab1 - . Gb1 -",
  b2: "Eb1! - - - - . Eb1! - - - - - . . Db2 -",
  c1: "Gb1! - - Bb1 - . Db2 - ~Eb2 - - Db2 - . Bb1 -",
  c2: "F1! - - A1 - . C2 - - - - - . . A1 -",
  d1: "Bb1! - - Db2 - . Eb2 - ~F2 - - Ab1 - . F1 -",
  h1: "Bb1! - - - - . Ab1 - ~F1 - - - - . Ab1 -",
  o0: "Bb1! . . . . . . . . . Bb1 - - - Ab1 -",
  o1: "Bb1! - - - - - - . . . Bb1 - - - Ab1 -",
  o2: "Bb1! - - - - - - . . . F1 - - - Db2 -",
  o3: "Bb1! - - - - - - . . . F1 - - - Ab1 -",
  p1: "Eb1! - - - - - - . . . Eb1 - - - Gb1 -",
  p2: "Eb1! - - - - - - . . . Bb1 - - - Db2 -",
  q1: "Gb1! - - - - - - . . . Gb1 - - - Eb2 -",
  q2: "F1! - - - - - - . . . F1 - - - A1 -",
  drop: "Bb1! - - - - - - - - - - - - . . .",
  end: "Bb1! - - - - . . . . . . . . . . .",
  B0: "Bb1! . . . F2 - ~Eb2 - . Db2 - ~Bb1! - - - -",
  B1: "Bb1! - - . F2 - ~Eb2 - . Db2 - ~Bb1! - - - -",
  B2: "Bb1! - - . F1 - ~Ab1 - - - . . . . Ab1 -",
  E1: "Eb1! - - . Bb1 - ~Ab1 - . Gb1 - ~Eb1! - - - -",
  E2: "Eb1! - - . Bb1 - ~Db2 - - - . . . . Db2 -",
  G1: "Gb1! - - . Db2 - ~Bb1 - . Ab1 - ~Gb1! - - - -",
  F1: "F1! - - . C2 - ~Eb2 - - - . . . . A1 -",
};

const REESE: Record<string, string> = {
  B0: "Bb1! . . . F2 - ~Eb2 - . Db2 - ~Bb1! - - - -",
  B1: "Bb1! - - . F2 - ~Eb2 - . Db2 - ~Bb1! - - - -",
  B2: "Bb1! - - . F2 - ~Ab2 - - - . . . . Ab1 -",
  E1: "Eb1! - - . Bb1 - ~Ab1 - . Gb1 - ~Eb1! - - - -",
  E2: "Eb1! - - . Bb1 - ~Db2 - - - . . . . Db2 -",
  G1: "Gb1! - - . Db2 - ~Bb1 - . Ab1 - ~Gb1! - - - -",
  F1: "F1! - - . C2 - ~Eb2 - - - . . . . A1 -",
};

const drivenRoot = (root: number, next: number, half: number, stopped: boolean): Array<readonly [number, number, number]> =>
  half === 0
    ? stopped
      ? [[0, 1.4, root], [6, 2, root], [10, 3, root], [14, 1.8, root + 7]]
      : [[0, 4, root], [6, 2, root], [10, 3, root], [14, 1.8, root + 7]]
    : [[0, 4, root], [6, 2, root], [10, 3, root], [14, 1.8, next]];

const APPROACH = [30, 30, 32, 37, 27, 33] as const;
const drivenRoots = (cycle: number): Note[] =>
  LAMENT.flatMap(({ root }, order) =>
    [0, 1].flatMap((half) =>
      order === 5 && half === 1
        ? [{ step: barStep(cycle, 11), len: 1.2, midi: root, vel: 1 }]
        : drivenRoot(root, APPROACH[order]!, half, order === 0).map(([step, len, midi]): Note => ({ step: barStep(cycle, order * 2 + half, step), len, midi, vel: step === 0 ? 1 : 0.86 })),
    ),
  );

const HALVING_STEPS = [0, 80, 120, 140, 150] as const;
const growing = (levels: readonly number[], midis: readonly number[], tag: string): Note[] =>
  HALVING_STEPS.flatMap((from, index) => {
    const vel = levels[index]!;
    if (vel <= 0) return [];
    const until = HALVING_STEPS[index + 1] ?? 160;
    return midis.map((midi): Note => ({ step: barStep(C.halve, 0, from), len: until - from - 0.4, midi, vel, tag }));
  });

export const reeseNotes: Note[] = settleLong(
  [
    ...growing([0, 0, 0.45, 0.7, 0.9], [29], "swell"),
    ...layNotes(REESE, C.drop2, "B0 B2 B1 B2 E1 E2 B1 B2 G1 F1 B1"),
    ...layNotes({ x: "Bb1! - - - - . . . . . . . . . . ." }, C.drop2, "x", { bar: 11 }),
    ...layNotes(REESE, C.switch, "B1 B2 B1 B2 E1 E2 B1 B2 G1 F1 B1"),
    ...layNotes({ x: "Bb1! - - - - . . . . . . . . . . ." }, C.switch, "x", { bar: 11 }),
    ...drivenRoots(C.loud),
    ...layNotes(REESE, C.both, "B1 B2 B1 B2 E1 E2 B1 B2 G1 F1 B1", { transpose: 12, vel: 0.9 }),
    ...layNotes(REESE, C.all, "B0 B2 B1 B2 E1 E2 B1 B2 G1 F1", { transpose: 12, vel: 0.9 }),
  ],
  4.5,
);

export const subLine: Note[] = settleLong(
  [
    ...layNotes(SUB, C.drop1, "a0 a2 a1 a4 b1 b2 a1 a2 c1 c2 d1 end"),
    ...layNotes(SUB, C.zither, "h1 a2 h1 a4 b1 b2 h1 a2 c1 c2 h1 end"),
    ...layNotes(SUB, C.open, "o0 o2 o1 o3 p1 p2 o1 o3 q1 q2 o1 end"),
    ...layNotes(SUB, C.trade, "drop _ drop _ b1 b2 a1 a2 c1 c2 d1 end"),
    ...layNotes(SUB, C.drop2, "B0 B2 B1 B2 E1 E2 B1 B2 G1 F1 B1 end"),
    ...layNotes(SUB, C.switch, "B1 B2 B1 B2 E1 E2 B1 B2 G1 F1 B1 end"),
    ...drivenRoots(C.loud),
    ...layNotes(SUB, C.both, "a1 a2 a1 a4 b1 b2 a1 a2 c1 c2 d1 end"),
    ...layNotes(SUB, C.all, "a0 a2 h1 a2 b1 b2 h1 a2 c1 c2"),
    ...layNotes(SUB, C.all, "drop", { bar: 10 }),
    ...layNotes(SUB, C.hands, "end"),
  ],
  4.5,
);

const KICK = {
  a: "X.........X.....",
  b: "X.........X..o..",
  c: "X..x......X.....",
  d: "X.....x...X.....",
  e: "X.........X...o.",
  p: "X.x.......X.....",
  q: "X.x.......Xx....",
  r: "X..x..x...X..x..",
  z: "X...............",
  k: "X.X.X.X.X.X.X.X.",
};
const SNARE = {
  a: "....X.......X...",
  b: "....X.......X..o",
  c: "....X..o....X...",
  z: "............X...",
  k: "o.o.x.x.x.x.X.X.",
  s1: "....X..x.o..X...",
  s2: "....X.x..x..X.xo",
  s3: "....X..xx.o.X..x",
  s4: "....X.x.xo.xX.xx",
};
const GHOST = {
  a: ".......g.g.....g",
  b: "..g....g.g....g.",
  c: ".g.....g.o.....g",
  d: ".......g.g.g...g",
  e: ".......o.o.....o",
  f: "..g....o.og....o",
  z: ".........g.....g",
};
const HAT = {
  a: "x.o.x.o.x.o.x.o.",
  b: "xgogxgogxgogxgog",
  z: "....xgogxgogxgog",
  t: "xgoxxgoxxgoxxgox",
};
const OPEN = {
  a: "..............o.",
  b: "......x.......x.",
  c: "..x...x...x...x.",
  z: "......x.......o.",
};
const RIDE = {
  a: "X.o.x.o.X.o.x.o.",
  t: "X..xo..xX..xo..x",
  z: "....x.o.X.o.x.o.",
};

const fillAt = (cycle: number, options: { unit?: number; vel?: number } = {}): Hit[] => loosen(barOf(cycle, 12), options);

export const kick: Hit[] = [
  ...layHits(KICK, C.one, "a a a c a a a c a a a z", { vel: 0.86 }),
  ...layHits(KICK, C.gather, "a a b c a a b d z z k", { vel: 0.92 }),
  ...layHits(KICK, C.drop1, "a a a c a b a c a b d z"),
  ...layHits(KICK, C.zither, "a c a d a c a d a b d z"),
  ...layHits(KICK, C.open, "a a a c a a a c a b d z"),
  ...layHits(KICK, C.trade, "p r q r _ _ _ _ a c d z"),
  ...layHits(KICK, C.lament, "z z z z z z z z z z z z", { vel: 0.6 }),
  ...layHits(KICK, C.halve, "k", { bar: 10 }),
  ...layHits(KICK, C.drop2, "a p a q a p a q a p r z"),
  ...layHits(KICK, C.switch, "p a q a p a q a p a r z"),
  ...layHits(KICK, C.loud, "a a d a a c d a a c d z"),
  ...layHits(KICK, C.both, "a p a c a p a q a p d z"),
  ...layHits(KICK, C.all, "a p d c a p d q a p z"),
  ...layHits(KICK, C.hands, "z"),
];
export const stick: Hit[] = [
  ...layHits(SNARE, C.one, "a a a a a a a a a a a", { vel: 0.85 }),
  ...fillAt(C.one, { unit: 0.5, vel: 0.9 }),
  ...layHits(SNARE, C.gather, "a a a a a a a a", { vel: 0.95 }),
  ...layHits({ a: "....o.......o..." }, C.lament, "_ _ _ _ a a a a a a a", { vel: 1 }),
];
const flammed = (events: readonly Hit[]): Hit[] =>
  events.map((hit) => {
    const bar = Math.floor(hit.step / 16) % CYCLE_BARS;
    return hit.tag === undefined && hit.step % 16 === 12 && (bar === 3 || bar === 7) && hit.vel > 0.9 ? { ...hit, tag: "flam" } : hit;
  });
export const snare: Hit[] = flammed([
  ...layHits(SNARE, C.gather, "k", { bar: 10 }),
  ...layHits(SNARE, C.drop1, "a a a b a a a b a a b"),
  ...fillAt(C.drop1),
  ...layHits(SNARE, C.zither, "a a a b a a a b a a c"),
  ...layHits(SNARE, C.open, "a a a a a a a b a a c"),
  ...layHits(SNARE, C.trade, "s1 s2 s3 s4 _ _ _ _ a a c"),
  ...layHits(SNARE, C.halve, "k", { bar: 10 }),
  ...layHits(SNARE, C.drop2, "a a c b a a c b a a s2"),
  ...fillAt(C.drop2),
  ...layHits(SNARE, C.switch, "c a c b a a c b a a s1"),
  ...layHits(SNARE, C.loud, "a a a b a a a b a a s2"),
  ...layHits(SNARE, C.both, "a c a b a c a b a c s3"),
  ...fillAt(C.both),
  ...layHits(SNARE, C.all, "a c a s1 a c a s2 a s3"),
]);
export const ghost: Hit[] = [
  ...layHits(GHOST, C.one, "_ _ _ _ a b a b a b a", { vel: 0.9 }),
  ...layHits(GHOST, C.gather, "a b a c a b a c"),
  ...layHits(GHOST, C.drop1, "z b a c a b a c d b d"),
  ...layHits(GHOST, C.zither, "d b d c d b d c d b d"),
  ...layHits(GHOST, C.open, "z a a b a a a b a b d"),
  ...layHits(GHOST, C.trade, "f _ f _ _ _ _ _ d b d"),
  ...layHits(GHOST, C.drop2, "z f e f e f e f e f _"),
  ...layHits(GHOST, C.switch, "e f e f e f e f e f e"),
  ...layHits(GHOST, C.loud, "z b e b e b e b e b _"),
  ...layHits(GHOST, C.both, "e f e f e f e f e f _"),
  ...layHits(GHOST, C.all, "z f e f e f e f e f"),
];
export const hat: Hit[] = [
  ...layHits(HAT, C.one, "a a a a a a a a b b b", { vel: 0.75 }),
  ...layHits(HAT, C.gather, "b b b b b b b b", { vel: 0.8 }),
  ...layHits(HAT, C.drop1, "z b b b b b b b b b b"),
  ...layHits(HAT, C.zither, "b b b b b b b b b b b"),
  ...layHits(HAT, C.open, "z b b b b b b b b b b", { vel: 0.85 }),
  ...layHits(HAT, C.trade, "b b b b _ _ _ _ b b b"),
  ...layHits(HAT, C.drop2, "z b t b t b t b t b t"),
  ...layHits(HAT, C.switch, "b b b b b b b b b b b"),
  ...layHits(HAT, C.loud, "z b b b b b b b b b b", { vel: 0.9 }),
  ...layHits(HAT, C.both, "b b b b b b b b b b b"),
  ...layHits(HAT, C.all, "z b b b b b b b b b"),
];
export const openHat: Hit[] = [
  ...layHits(OPEN, C.gather, "a a a a a a a a", { vel: 0.8 }),
  ...layHits(OPEN, C.drop1, "z a a a b b b b c c b"),
  ...layHits(OPEN, C.zither, "b b b b b b b b c c b"),
  ...layHits(OPEN, C.trade, "c c c c _ _ _ _ c c b"),
  ...layHits(OPEN, C.drop2, "z b b b c c b b c c b"),
  ...layHits(OPEN, C.switch, "b b b b b b b b c c b"),
  ...layHits(OPEN, C.both, "b b b b c c b b c c b"),
  ...layHits(OPEN, C.all, "z c c c c c c c c c"),
];
export const ride: Hit[] = [
  ...layHits(RIDE, C.open, "z a a a a a a a a a a"),
  ...layHits(RIDE, C.switch, "a a a t t t a a a t t", { vel: 0.9 }),
  ...layHits(RIDE, C.loud, "z a a a a a a a a a a"),
  ...layHits(RIDE, C.all, "z a a a a a a a a a", { vel: 0.95 }),
];

const heads = (cycle: number, bars: readonly number[], vel = 0.75): Hit[] => bars.map((bar) => ({ step: barStep(cycle, bar), vel: bar === 0 ? 1 : vel }));
export const crash: Hit[] = [
  { step: barStep(C.one, 0), vel: 0.6 },
  ...heads(C.drop1, [0, 4, 8]),
  ...heads(C.zither, [0, 4, 8]),
  ...heads(C.open, [0, 4, 8], 0.8),
  ...heads(C.trade, [0, 8], 0.9),
  ...heads(C.drop2, [0, 4, 8]),
  ...heads(C.switch, [0, 3, 6, 9], 0.85),
  ...heads(C.loud, [0, 2, 4, 6, 8, 10], 0.8),
  ...heads(C.both, [0, 4, 8]),
  ...heads(C.all, [0, 4, 8, 10], 0.85),
  { step: barStep(C.hands, 0), vel: 0.95 },
];

export const tom: Hit[] = [
  ...layHits({ k: "o.o.x.x.x.x.X.X." }, C.gather, "k", { bar: 10 }),
  ...fillAt(C.zither),
  ...layHits({ k: "o.o.x.x.x.x.X.X." }, C.halve, "k", { bar: 10 }),
  ...fillAt(C.loud),
  ...fillAt(C.all, { unit: 2 }),
];

const ANSWER = { a: "........X..x....", k: "x.x.x.x.x.X.X.X." };
const answerBars = (cycle: number, levels: readonly number[]): Hit[] =>
  levels.flatMap((vel, index) => (vel <= 0 ? [] : layHits(ANSWER, cycle, "a", { bar: index * 2 + 1, vel })));

export const lead: Hit[] = [
  ...answerBars(C.call, [0, 0.66, 0, 0.78, 0.86]),
  ...answerBars(C.one, [0.9, 0.9, 0.9, 0.9, 0.9]),
  ...answerBars(C.gather, [0.95, 0.95, 0.95, 0.95]),
  ...layHits(ANSWER, C.gather, "k", { bar: 10 }),
  ...answerBars(C.drop1, [1, 1, 1, 1, 1]),
  ...answerBars(C.zither, [1, 1, 1, 1, 1]),
  ...answerBars(C.open, [0.9, 0.9, 0.9, 0.9, 0.9]),
  ...answerBars(C.trade, [0, 0, 1, 1, 1]),
  ...layHits(ANSWER, C.halve, "k", { bar: 10 }),
  ...answerBars(C.drop2, [1, 1, 1, 1, 1]),
  ...answerBars(C.switch, [1, 1, 1, 1, 1]),
  ...answerBars(C.both, [1, 1, 1, 1, 1]),
  ...answerBars(C.all, [1, 1, 1, 1, 1]),
  ...answerBars(C.hands, [1, 1, 1, 1, 0.95, 0.95]),
  ...answerBars(C.again, [0.86, 0.78, 0.7, 0.62]),
];

export const crowdCount = (step: number): number => {
  const cycle = step / (CYCLE_BARS * 16);
  if (cycle < C.one) return 1;
  if (cycle < C.gather) return 2 + (cycle - C.one) * 3;
  if (cycle < C.drop1) return 6 + (cycle - C.gather) * 18;
  if (cycle < C.record) return 24;
  if (cycle < C.halve) return 10;
  if (cycle < C.drop2) return 8 + (cycle - C.halve) * 19;
  if (cycle < C.hands) return 24;
  if (cycle < C.again) return Math.max(1, 24 * 2 ** (-(cycle - C.hands) * 4.6));
  return 1;
};

const TWO = { a: "x.o.x.o.x.o.x.o.", q: "x...x...x...x..." };
const THREE = { a: "x..ox..ox..ox..o", q: "x...x...x...x..." };
const OFF = { a: ".o...o...o...o..", q: "................" };
const weave = (cycle: number, order: string, vel: number, bar = 0): Hit[] =>
  byTime(
    layHits(TWO, cycle, order, { vel, tag: "two", bar }),
    layHits(THREE, cycle, order, { vel, tag: "three", bar }),
    layHits(OFF, cycle, order, { vel: vel * 0.8, tag: "offbeat", bar }),
  );

export const HALVING = HALVING_STEPS;
const halvingSticks = (): Hit[] => {
  const start = barStep(C.halve, 0);
  const every = [4, 2, 1, 1, 1];
  return HALVING.flatMap((from, index) => {
    const to = HALVING[index + 1] ?? 160;
    const gap = every[index]!;
    return Array.from({ length: Math.floor((to - from) / gap) }, (_, count): Hit => {
      const step = from + count * gap;
      const rise = step / 160;
      return { step: start + step, vel: Math.min(1, (count === 0 ? 1 : step % 8 === 0 ? 0.86 : step % 4 === 0 ? 0.78 : step % 2 === 0 ? 0.6 : 0.5) * (0.88 + 0.2 * rise)), tag: "all" };
    });
  });
};

export const crowdAnswer: Hit[] = [
  ...lead.filter((hit) => hit.step >= barStep(C.one, 0) && hit.step < barStep(C.again, 0)).map((hit) => ({ ...hit, tag: "all" })),
  ...fillAt(C.switch),
].toSorted((first, second) => first.step - second.step);

export const mbiwi: Hit[] = [
  ...weave(C.gather, "a a a a a a a a q q", 0.55),
  ...weave(C.drop1, "_ a a a a a a a a a a", 0.42),
  ...weave(C.zither, "a a a a a a a a a a a", 0.42),
  ...weave(C.trade, "_ _ _ _ a a a a a a a", 0.6),
  ...weave(C.lament, "_ _ _ _ a a a a a a a a", 0.4),
  ...halvingSticks(),
  ...weave(C.drop2, "_ a a a a a a a a a a", 0.42),
  ...weave(C.switch, "a a a a a a a a a a a", 0.6),
  ...weave(C.both, "a a a a a a a a a a a", 0.42),
  ...weave(C.all, "_ a a a a a a a a a", 0.55),
  ...weave(C.hands, "a a a a a a a a a a a a", 0.62),
];

const LOW = { a: "x.....o...x...o.", b: "x.....o...x..oo.", k: "X.X.X.X.X.X.X.X.", h: "x.........x....." };
const MID = { a: "..o..x..o..x..x.", b: "..o..x..o.xx.ox.", k: "X.X.X.X.X.X.X.X." };
const MID_SLAP = { a: "x......x.....x..", b: "x......x....x..x" };
const HIGH = { a: "x.oxx.oxx.oxx.ox" };
const drumCircle = (cycle: number, bar: number, count: number, vel: number): { low: Hit[]; mid: Hit[]; high: Hit[] } => {
  const order = Array.from({ length: count }, (_, index) => (index % 2 === 0 ? "a" : "b")).join(" ");
  const steady = Array.from({ length: count }, () => "a").join(" ");
  return {
    low: layHits(LOW, cycle, order, { bar, vel }),
    mid: byTime(layHits(MID, cycle, order, { bar, vel }), layHits(MID_SLAP, cycle, order, { bar, vel: vel * 0.85, tag: "slap" })),
    high: layHits(HIGH, cycle, steady, { bar, vel: vel * 0.7 }),
  };
};
const circles = [
  drumCircle(C.gather, 0, 8, 1),
  drumCircle(C.zither, 0, 11, 0.9),
  drumCircle(C.trade, 4, 4, 1),
  drumCircle(C.trade, 8, 3, 0.95),
  drumCircle(C.switch, 3, 3, 0.95),
  drumCircle(C.switch, 9, 2, 0.95),
  drumCircle(C.both, 0, 11, 0.85),
  drumCircle(C.all, 1, 9, 0.9),
  drumCircle(C.hands, 0, 8, 1),
];
export const msindrioHits: Hit[] = [
  ...circles.flatMap(({ low }) => low),
  ...layHits(LOW, C.gather, "k", { bar: 10 }),
  ...layHits(LOW, C.lament, "_ _ _ _ h h h h h h h h", { vel: 0.7 }),
  ...HALVING.map((step): Hit => ({ step: barStep(C.halve, 0, step), vel: 0.95 })),
  ...layHits(LOW, C.halve, "_ h h h h h h h h h", { vel: 0.55 }),
  ...[0.85, 0.72, 0.6, 0.5].flatMap((vel, index) => layHits(LOW, C.hands, "h", { bar: 8 + index, vel })),
  ...layHits(LOW, C.halve, "k", { bar: 10 }),
  ...fillAt(C.trade),
];
export const fumbaHits: Hit[] = [
  ...circles.flatMap(({ mid }) => mid),
  ...layHits(MID, C.gather, "k", { bar: 10, tag: "slap" }),
  ...layHits(MID, C.halve, "k", { bar: 10, tag: "slap" }),
];
export const doriHits: Hit[] = circles.flatMap(({ high }) => high);

const SHAKE = { a: "xgogxgogxgogxgog", b: "xoxoxoxoxoxoxoxo", z: "....xgogxgogxgog" };
export const shakerHits: Hit[] = [
  ...layHits(SHAKE, C.one, "_ _ _ _ a a a a a a a", { vel: 0.85 }),
  ...layHits(SHAKE, C.gather, "a a a a a a a a b b", { vel: 0.95 }),
  ...layHits(SHAKE, C.drop1, "z a a a a a a a a a a"),
  ...layHits(SHAKE, C.zither, "a a a a a a a a a a a"),
  ...layHits(SHAKE, C.open, "z b b b b b b b b b b", { vel: 0.8 }),
  ...layHits(SHAKE, C.trade, "_ _ _ _ b b b b a a a"),
  ...layHits(SHAKE, C.lament, "_ _ _ _ a a a a a a a a", { vel: 0.8 }),
  ...layHits(SHAKE, C.drop2, "z a a a a a a a a a a"),
  ...layHits(SHAKE, C.switch, "a a a a a a a a a a a"),
  ...layHits(SHAKE, C.loud, "z a a a a a a a a a a"),
  ...layHits(SHAKE, C.both, "a a a a a a a a a a a"),
  ...layHits(SHAKE, C.all, "z a a a a a a a a a"),
  ...layHits(SHAKE, C.hands, "a a a a a a a a", { vel: 0.95 }),
  ...[0.8, 0.66, 0.54, 0.44].flatMap((vel, index) => layHits(SHAKE, C.hands, "a", { bar: 8 + index, vel })),
];

export const clapHits: Hit[] = [
  ...[C.gather, C.halve].flatMap((cycle) => [
    ...layHits({ k: "X.X.X.X.X.X.X.X." }, cycle, "k", { bar: 10 }),
    ...layHits({ k: "X.X.X.X.X.X.X.X." }, cycle, "k", { bar: 10, tag: "stomp" }),
  ]),
  ...fillAt(C.open),
  ...fillAt(C.switch),
  ...layHits({ a: "....x.......x..." }, C.hands, "a a a a a a a a", { vel: 0.9 }),
  ...layHits({ a: "x.........x....." }, C.hands, "a a a a a a a a", { vel: 0.9, tag: "stomp" }),
].toSorted((first, second) => first.step - second.step);

export const footHits: Hit[] = [
  ...layHits({ a: "o.........g....." }, C.call, "a a a a a a a a a a", { vel: 0.8 }),
  ...layHits({ a: "x.........o....." }, C.again, "a a a a a a a a a", { vel: 0.9 }),
];

export const knock: Hit[] = DROPS.map((bar) => knockAt(TRACK, bar));

type Chord = readonly number[];
const SHOUT: Record<string, readonly [Chord, Chord]> = {
  minor: [[65, 70, 72], [65, 70, 73]],
  major: [[65, 70, 72], [65, 70, 74]],
  four: [[70, 75, 77], [70, 75, 78]],
  five: [[60, 65, 67], [60, 65, 69]],
};
const shouts = (cycle: number, order: ReadonlyArray<string | undefined>, vel = 1): Note[] =>
  order.flatMap((name, index) => {
    if (name === undefined) return [];
    const [first, second] = SHOUT[name]!;
    const bar = index * 2 + 1;
    return [
      ...first.map((midi): Note => ({ step: barStep(cycle, bar, 8), len: 2.9, midi, vel, tag: "e" })),
      ...second.map((midi): Note => ({ step: barStep(cycle, bar, 11), len: 4.4, midi, vel, tag: "a" })),
    ];
  });

export const choirNotes: Note[] = [
  ...shouts(C.drop1, ["minor", "minor", "four", "major", "five"]),
  ...shouts(C.zither, ["minor", "minor", "four", "major", "five"]),
  ...shouts(C.trade, [undefined, undefined, "four", "major", "five"]),
  ...shouts(C.drop2, ["minor", "major", "four", "minor", "five"]),
  ...shouts(C.switch, ["minor", "major", "four", "minor", "five"]),
  ...shouts(C.both, ["minor", "minor", "four", "major", "five"]),
  ...shouts(C.all, ["major", "major", "four", "major", "five"]),
];

const LONG = [
  { still: [61, 66], nine: 68, third: 70 },
  { still: [63, 68], nine: 70, third: 72 },
  { still: [60, 65], nine: 67, third: 68 },
  { still: [65, 70], nine: 72, third: 73 },
  { still: [70, 75], nine: 77, third: 78 },
  { still: [65, 72], nine: 67, third: 69 },
] as const;

const lamentVoices = (cycle: number, vel: number, clears: boolean): Note[] =>
  LONG.flatMap(({ still, nine, third }, order) => {
    const from = barStep(cycle, order * 2);
    const closing = clears && order === 5;
    const turn = closing ? 8 : 16;
    const last = closing ? 15.6 : order === 5 ? 27 : 31.5;
    return [
      ...still.map((midi): Note => ({ step: from, len: last, midi, vel: vel * 0.82, tag: "settle" })),
      { step: from, len: turn - 0.2, midi: nine, vel, tag: "settle" },
      { step: from + turn, len: last - turn, midi: third, vel, tag: "settle" },
    ];
  });

const OPEN_CHORDS = [
  { bar: 0, bars: 2, still: [65, 70], nine: 72, third: 73 },
  { bar: 2, bars: 2, still: [65, 70], nine: 72, third: 74 },
  { bar: 4, bars: 2, still: [70, 75], nine: 77, third: 78 },
  { bar: 6, bars: 2, still: [65, 70], nine: 72, third: 73 },
  { bar: 8, bars: 1, still: [61, 66], nine: 68, third: 70 },
  { bar: 9, bars: 1, still: [60, 65], nine: 67, third: 69 },
  { bar: 10, bars: 1.4, still: [65, 70], nine: 72, third: 73 },
] as const;

const openVoices = (cycle: number, vel: number): Note[] =>
  OPEN_CHORDS.flatMap(({ bar, bars, still, nine, third }) => {
    const from = barStep(cycle, bar) + (bar === 0 ? 4 : 0);
    const until = barStep(cycle, bar) + bars * 16 - 0.6;
    const turn = barStep(cycle, bar) + (bars === 2 ? 20 : bars * 10);
    return [
      ...still.map((midi): Note => ({ step: from, len: until - from, midi, vel: vel * 0.82, tag: "settle" })),
      { step: from, len: turn - from - 0.2, midi: nine, vel, tag: "settle" },
      { step: turn, len: until - turn, midi: third, vel, tag: "settle" },
    ];
  });

const everyoneSings = (vel: number): Note[] =>
  OPEN_CHORDS.slice(0, 6).flatMap(({ bar, bars, still, nine, third }) => {
    const from = barStep(C.all, bar) + (bar === 0 ? 4 : 0);
    const until = barStep(C.all, bar + bars) - 0.6;
    const turn = barStep(C.all, bar + bars - 1, 11);
    const last = third === 73 ? 74 : third;
    return [
      ...still.map((midi): Note => ({ step: from, len: until - from, midi, vel: vel * 0.82, tag: "settle" })),
      ...(bars === 1 ? [{ step: from, len: turn - from - 0.2, midi: nine, vel, tag: "settle" }] : []),
      { step: turn, len: until - turn, midi: last, vel, tag: "settle" },
    ];
  });

export const longVoices: Note[] = [...openVoices(C.open, 0.9), ...lamentVoices(C.lament, 0.86, false), ...lamentVoices(C.loud, 1, true), ...everyoneSings(1.1)];

const STRING_LAMENT = [
  { still: [42, 49], nine: 56, third: 58 },
  { still: [44, 51], nine: 58, third: 60 },
  { still: [41, 48], nine: 55, third: 56 },
  { still: [46, 53], nine: 60, third: 61 },
  { still: [39, 46], nine: 53, third: 54 },
  { still: [41, 48], nine: 55, third: 57 },
] as const;

const bowed = (cycle: number, vel: number, clears: boolean): Note[] =>
  STRING_LAMENT.flatMap(({ still, nine, third }, order) => {
    const from = barStep(cycle, order * 2);
    const closing = clears && order === 5;
    const turn = closing ? 8 : 16;
    const last = closing ? 15.2 : 31.4;
    return [
      ...still.map((midi): Note => ({ step: from, len: last, midi, vel: vel * 0.85, tag: "settle" })),
      { step: from, len: turn - 0.3, midi: nine, vel, tag: "settle" },
      { step: from + turn, len: last - turn, midi: third, vel, tag: "settle" },
    ];
  });

export const bowedNotes: Note[] = [
  { step: barStep(C.record, 0), len: 62, midi: 34, vel: 0.8, tag: "settle" },
  { step: barStep(C.record, 0), len: 62, midi: 41, vel: 0.7, tag: "settle" },
  { step: barStep(C.record, 4), len: 62, midi: 32, vel: 0.8, tag: "settle" },
  { step: barStep(C.record, 4), len: 62, midi: 39, vel: 0.7, tag: "settle" },
  { step: barStep(C.record, 8), len: 62, midi: 29, vel: 0.85, tag: "settle" },
  { step: barStep(C.record, 8), len: 62, midi: 41, vel: 0.75, tag: "settle" },
  ...bowed(C.lament, 0.8, false),
  ...growing([0.5, 0.62, 0.74, 0.86, 1], [41, 48], "swell"),
  ...bowed(C.loud, 0.95, true),
];

const Z: Record<string, string> = {
  i1: "Bb3 . F4 Bb4 . F4 . Eb4 . Db4 . F4 . Eb4 . .",
  i2: "Db4 . Eb4 . F4 . Bb3 . . . . . . . Ab3 .",
  i3: "Bb4 . F4 Ab4 . F4 . Eb4 . F4 . Eb4 . Db4 . .",
  iv1: "Eb4 . Bb4 Eb5 . Bb4 . Ab4 . Gb4 . Ab4 . Bb4 . .",
  iv2: "Gb4 . Ab4 . Bb4 . Eb4 . . . . . . . Db4 .",
  VI: "Bb3 . Db4 Gb4 . Db4 . Bb4 . Gb4 . Db4 . Bb3 . .",
  V: "C4 . F4 A4 . F4 . C5 . . . . . . Eb4 .",
};
const LEFT: Record<string, string> = {
  i: "Bb2 . . F3 . . . . Bb2 . . F3 . . . .",
  iv: "Eb3 . . Bb2 . . . . Eb3 . . Bb2 . . . .",
  VI: "Gb2 . . Db3 . . . . Gb2 . . Db3 . . . .",
  V: "F2 . . C3 . . . . F2 . . C3 . . . .",
};
export const zitherNotes: Note[] = [
  ...layNotes(LEFT, C.zither, "i i i i iv iv i i VI V i", { transpose: 12, vel: 0.72, tag: "drone" }),
  ...layNotes(LEFT, C.hands, "i i i i iv iv i i", { transpose: 12, vel: 0.62, tag: "drone" }),
  ...layNotes(Z, C.zither, "i1 i2 i3 i2 iv1 iv2 i1 i2 VI V i3", { transpose: 12, vel: 0.92 }),
  ...layNotes(Z, C.trade, "_ _ _ _ _ _ _ _ VI V i3", { transpose: 12, vel: 0.9 }),
  ...layNotes(Z, C.both, "_ _ _ _ iv1 iv2 i1 i2 VI V i3", { transpose: 12, vel: 0.85 }),
  ...layNotes(Z, C.all, "i1 i2 i3 i2 iv1 iv2 i1 i2 VI V", { transpose: 12, vel: 0.92 }),
  ...layNotes(Z, C.hands, "i1 i2 i3 i2 iv1 iv2 i1 i2 _ _ _ _", { transpose: 12, vel: 0.8 }),
];

const questions = [
  ask(barStep(C.call, 11), 41, { hold: 8 }),
  ask(barStep(C.record, 3), 41, { hold: 9 }),
  ask(barStep(C.record, 7), 41, { hold: 9 }),
  ask(barStep(C.again, 10), 41, { hold: 12, vel: 0.9 }),
];
export const askNotes: Note[] = questions.flatMap(({ notes }) => notes);
export const askStrokes: Hit[] = questions.map(({ stroke }) => stroke);
export const holeStrokes: Hit[] = HEADS.map((bar) => ({ step: bar * 16 + 1.7, vel: 0.95, tag: "needle", free: true }));

type Word = { step: number; line: string; text: string; lift: number; endSec?: number; roomDb?: number };
export const WORDS: readonly Word[] = [
  { step: barStep(C.gather, 8), line: "how-would-you-describe-the-shaking", text: "How would you describe the shaking?", lift: 1 },
  { step: barStep(C.halve, 0, HALVING[0]), line: "not-felt", text: "Not felt.", lift: 0 },
  { step: barStep(C.halve, 0, HALVING[1]), line: "weak", text: "Weak.", lift: 1 },
  { step: barStep(C.halve, 0, HALVING[2]), line: "moderate", text: "Moderate.", lift: -1, endSec: 0.68, roomDb: -4 },
  { step: barStep(C.halve, 0, HALVING[3]), line: "strong", text: "Strong.", lift: 2 },
  { step: barStep(C.halve, 0, HALVING[4]), line: "violent", text: "Violent.", lift: 2 },
  { step: barStep(C.again, 8), line: "how-would-you-describe-the-shaking", text: "How would you describe the shaking?", lift: -4 },
];

export const at = { ...C };
