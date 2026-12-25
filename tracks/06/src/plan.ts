import { ask, at, barsOf, byTime, createGrid, knockAt, loosen, midi, sections, type Hit, type Note } from "../../../common/src/index.ts";

export const TRACK = 6;
export const BPM = 167;
export const TAIL_SEC = 8;
export const PERIOD_BARS = 64;

export const PLAN = sections([
  ["fall", 8],
  ["ring", 8],
  ["gather", 16],
  ["drop1-straight", 16],
  ["drop1-swell", 16],
  ["drop1-tide", 16],
  ["drop1-burst", 16],
  ["nine-days", 32],
  ["drop2-horn", 16],
  ["drop2-answer", 16],
  ["drop2-both", 16],
  ["ebb", 16],
]);

export const GRID = createGrid(BPM, barsOf(PLAN), TAIL_SEC);

export const DROPS = [32, 128] as const;
export const HOLES = [32, 64, 128, 160] as const;
export const HOLE_END = 8;
export const STILL = [47, 79, 95, 143, 175] as const;
export const DRUMS_END = 184;
export const ASKED = 188;
export const TOGETHER = { from: at(160, HOLE_END), to: at(173) } as const;

export const DAY_STEPS = 60;
export const RECORD_START = at(126, 8) - 9 * DAY_STEPS;
export const dayAt = (day: number): number => RECORD_START + day * DAY_STEPS;

export const place = (bar: number): number => Math.sin((2 * Math.PI * bar) / PERIOD_BARS);
export const speed = (bar: number): number => Math.abs(Math.cos((2 * Math.PI * bar) / PERIOD_BARS));

export type Growl = "ooh" | "aah" | "yei" | "low" | "moan";
export type Blast = "deep" | "wide" | "short" | "bray";
export type Light = "piano" | "tuba" | "bell" | "pluck" | "drum" | "hull";
export type Timbre = Growl | Blast | Light | "boom";

const GROWLS: ReadonlySet<Timbre> = new Set(["ooh", "aah", "yei", "low", "moan"]);
const BLASTS: ReadonlySet<Timbre> = new Set(["deep", "wide", "short", "bray"]);
const SETTLING: ReadonlySet<Timbre> = new Set(["moan", "bray"]);
const HELD: ReadonlySet<Timbre> = new Set(["ooh", "aah", "yei", "low", "deep", "wide", "boom"]);

export const isGrowl = (timbre: Timbre): timbre is Growl => GROWLS.has(timbre);
export const isBlast = (timbre: Timbre): timbre is Blast => BLASTS.has(timbre);

export const STRAIGHT = [0, 3, 6, 9, 12, 15, 18, 21, 24] as const;
export const SWELL = [0, 3, 6, 8, 11, 14, 16, 19, 22] as const;
export const COMING = [0, 6, 11, 15, 18, 20, 22, 23, 24] as const;
export const GOING = [0, 1, 2, 4, 6, 9, 13, 18, 24] as const;
export const BURST = [0, 1.5, 3, 9, 10.5, 12, 18, 19.5, 21] as const;

const PITCH: Record<Timbre, number> = {
  ooh: midi("F1"),
  aah: midi("F1"),
  yei: midi("F1"),
  low: midi("F1"),
  moan: midi("F1"),
  piano: midi("F3"),
  tuba: midi("F2"),
  bell: midi("F5"),
  pluck: midi("F2"),
  drum: midi("F3"),
  hull: midi("F3"),
  boom: midi("F1"),
  deep: midi("F1"),
  wide: midi("F1"),
  short: midi("F1"),
  bray: midi("F1"),
};

export type Beat = Note & { tag: string; timbre: Timbre; count: number };

const untilBarLine = (step: number): number => 16 - (((step % 16) + 16) % 16);

const lengthFor = (timbre: Timbre, start: number, gap: number, hold: number): number => {
  if (SETTLING.has(timbre)) return untilBarLine(start) - 0.6;
  if (HELD.has(timbre)) return Math.min(hold, Math.max(gap, 4), untilBarLine(start) - 0.4);
  return Math.min(2.5, gap, untilBarLine(start) - 0.1);
};

const tagOf = (timbre: Timbre): string => (SETTLING.has(timbre) ? "settle" : timbre);

const say = (
  bar: number,
  layout: readonly number[],
  words: string,
  options: { scale?: number; vel?: number; accents?: readonly number[]; hold?: number } = {},
): Beat[] => {
  const stretch = options.scale ?? 1;
  return words.split(/\s+/u).flatMap((word, count) => {
    if (word === "-") return [];
    const timbre = word as Timbre;
    const place = layout[count];
    if (place === undefined || !(timbre in PITCH)) throw new Error("譜面を読めません: " + words);
    const start = place * stretch;
    const gap = ((layout[count + 1] ?? place + 8) - place) * stretch;
    return [
      {
        step: at(bar) + start,
        len: lengthFor(timbre, start, gap, options.hold ?? 5),
        midi: PITCH[timbre],
        vel: (options.vel ?? 1) * (options.accents?.[count] ?? 1),
        tag: tagOf(timbre),
        timbre,
        count,
      },
    ];
  });
};

const TURN = "ooh piano tuba aah bell pluck yei drum moan";
const BACK = "yei drum pluck aah bell tuba ooh piano moan";
const SWELL_TURN = "low bell piano ooh drum tuba aah bell moan";
const SWELL_BACK = "aah bell drum low piano pluck ooh bell moan";
const BURST_TURN = "ooh piano bell aah tuba pluck yei drum moan";
const BURST_BACK = "yei bell drum ooh pluck bell aah piano moan";
const HORNS = "deep short wide short deep short wide short bray";
const HORNS_HULL = "deep hull wide short deep hull wide short bray";
const ANSWER = "deep hull drum wide bell piano deep hull bray";
const ANSWER_BACK = "wide drum bell deep hull piano wide hull bray";
const SOFT = "piano bell pluck piano bell tuba piano bell drum";

const FADING = [1, 0.92, 0.86, 0.82, 0.78, 0.74, 0.7, 0.66, 0.62] as const;

const intro: Beat[] = [
  ...say(0, STRAIGHT, SOFT, { scale: 4, vel: 0.95, accents: FADING }),
  ...say(8, STRAIGHT, SOFT, { scale: 2, vel: 0.85 }),
  ...say(12, STRAIGHT, SOFT, { scale: 2, vel: 0.9 }),
  ...[16, 18, 20, 22, 24, 26, 28].flatMap((bar) => say(bar, STRAIGHT, SOFT, { vel: 0.72 + (bar - 16) * 0.018 })),
  ...say(30, [0], "boom"),
];

const straight: Beat[] = [
  ...say(32, STRAIGHT, "low - - aah bell pluck yei drum moan"),
  ...say(34, STRAIGHT, TURN),
  ...say(36, STRAIGHT, BACK),
  ...say(38, STRAIGHT, "ooh piano tuba aah bell pluck yei - -"),
  ...say(40, STRAIGHT, TURN),
  ...say(42, STRAIGHT, BACK),
  ...say(44, STRAIGHT, "ooh piano tuba aah bell - - - -"),
  ...say(45, [0], "low"),
  ...say(47, [0], "boom"),
];

const swell: Beat[] = [
  ...say(48, SWELL, SWELL_TURN),
  ...say(50, SWELL, SWELL_TURN),
  ...say(52, SWELL, SWELL_BACK),
  ...say(56, SWELL, SWELL_TURN),
  ...say(58, SWELL, SWELL_BACK),
  ...say(60, SWELL, SWELL_TURN),
  ...say(62, SWELL, "aah bell drum low piano pluck - - -"),
  ...say(63, [0], "low"),
];

const tide: Beat[] = [
  ...say(64, [0], "low"),
  ...say(72, COMING, "- tuba piano bell pluck drum bell piano -"),
  ...say(74, GOING, "- bell pluck drum piano bell tuba drum -"),
  ...say(79, [0], "boom"),
];

const burst: Beat[] = [
  ...say(80, BURST, BURST_TURN),
  ...say(82, BURST, BURST_TURN),
  ...say(84, BURST, BURST_BACK),
  ...say(86, BURST, "ooh piano bell aah tuba pluck low - -"),
  ...say(88, BURST, BURST_TURN),
  ...say(90, BURST, BURST_BACK),
  ...say(92, BURST, BURST_TURN),
  ...say(94, [0], "low"),
  ...say(95, [0], "boom"),
];

const horns: Beat[] = [
  ...say(128, STRAIGHT, "deep - wide short deep short wide short bray", { scale: 2, hold: 5.4 }),
  ...say(132, STRAIGHT, HORNS_HULL, { scale: 2, hold: 5.4 }),
  ...say(136, STRAIGHT, HORNS, { scale: 2, hold: 5.4 }),
  ...say(140, STRAIGHT, "deep hull wide - - - - - -", { scale: 2, hold: 5.4 }),
  ...say(141, [0], "deep"),
  ...say(143, [0], "boom"),
];

const answer: Beat[] = [
  ...say(144, STRAIGHT, ANSWER),
  ...say(146, STRAIGHT, ANSWER),
  ...say(148, STRAIGHT, ANSWER_BACK),
  ...say(150, STRAIGHT, "deep hull drum wide bell piano deep - -"),
  ...say(152, STRAIGHT, ANSWER),
  ...say(154, STRAIGHT, ANSWER_BACK),
  ...say(156, STRAIGHT, ANSWER),
  ...say(158, STRAIGHT, "wide drum bell deep hull - - - -"),
  ...say(159, [0], "deep"),
];

const PARTNER: Partial<Record<Timbre, Timbre>> = { low: "deep", ooh: "short", aah: "deep", yei: "wide", moan: "bray", drum: "hull" };

const together = (bar: number, layout: readonly number[], words: string, hornVel = 0.85): Beat[] => {
  const beats = say(bar, layout, words, { hold: 2.25 });
  const partners = beats.flatMap((beat) => {
    const timbre = PARTNER[beat.timbre];
    return timbre === undefined ? [] : [{ ...beat, timbre, midi: PITCH[timbre], tag: tagOf(timbre), vel: isBlast(timbre) ? hornVel : 1 }];
  });
  return byTime(beats, partners);
};

const both: Beat[] = [
  ...together(160, STRAIGHT, "low - - aah bell pluck yei drum moan"),
  ...together(162, STRAIGHT, TURN),
  ...together(164, STRAIGHT, BACK),
  ...together(166, STRAIGHT, "ooh piano tuba aah bell pluck yei hull bray"),
  ...together(168, SWELL, "aah drum pluck yei bell tuba ooh piano moan", 1),
  ...together(170, SWELL, "ooh piano tuba yei bell pluck aah hull bray", 1),
  ...together(172, STRAIGHT, "ooh piano tuba aah bell - - - -", 1),
  ...say(173, [0], "deep"),
  ...say(175, [0], "boom"),
];

export const HEAVY_STRIKES: readonly Hit[] = both.filter(({ timbre }) => isBlast(timbre)).map(({ step }) => ({ step, vel: 1 }));
export const LIGHT_STRIKES: readonly Hit[] = both.filter(({ timbre }) => !isBlast(timbre) && !isGrowl(timbre) && timbre !== "boom").map(({ step }) => ({ step, vel: 1 }));
export const TIDE_STRIKES: readonly Hit[] = tide.filter(({ step }) => step >= at(72) && step < at(76)).map(({ step }) => ({ step, vel: 1 }));

const ebb: Beat[] = [
  ...say(176, STRAIGHT, TURN),
  ...say(178, STRAIGHT, ANSWER),
  ...say(180, STRAIGHT, "deep hull drum wide bell piano deep hull bray", { scale: 2, vel: 0.95, hold: 5.4 }),
  ...say(184, [0, 12, 24, 36, 48], "boom bell pluck piano bell", { vel: 0.85, accents: [1, 0.85, 0.76, 0.68, 0.6] }),
];

const sustained = (beat: Beat): boolean => isGrowl(beat.timbre) || isBlast(beat.timbre);

const untangled = (beats: readonly Beat[]): Beat[] =>
  beats.map((beat, index) => {
    if (!sustained(beat)) return beat;
    const next = beats.slice(index + 1).find((later) => sustained(later) && later.step > beat.step);
    return next === undefined ? beat : { ...beat, len: Math.min(beat.len, next.step - beat.step - 0.15) };
  });

export const BEATS: readonly Beat[] = untangled(byTime(intro, straight, swell, tide, burst, horns, answer, both, ebb));

export const beatsOf = (...timbres: readonly Timbre[]): Beat[] => BEATS.filter((beat) => timbres.includes(beat.timbre));

export type Opening = { at: number; bright: number };
export type Sway = Note & { openings: readonly Opening[]; settling: boolean };

const swayed = (
  bar: number,
  layout: readonly number[],
  bright: readonly number[],
  options: { vel?: number; settles?: boolean; bars?: readonly number[] } = {},
): Sway[] =>
  (options.bars ?? [0, 1]).map((turn) => {
    const inside = layout.flatMap((step, count) => (Math.floor(step / 16) === turn ? [{ at: step - turn * 16, bright: bright[count] ?? 0.6 }] : []));
    const settling = options.settles === true && turn === 1;
    return { step: at(bar + turn), len: 15.4, midi: midi("F1"), vel: options.vel ?? 1, openings: inside, settling };
  });

const RISING = [0.3, 0.4, 0.5, 0.58, 0.66, 0.74, 0.82, 0.9, 1] as const;
const SINKING = [1, 0.9, 0.86, 0.8, 0.72, 0.64, 0.56, 0.48, 0.7] as const;
const ARCHED = [0.45, 0.6, 0.75, 0.9, 1, 0.9, 0.75, 0.6, 0.8] as const;
const LOOSE = [0, 2, 4, 8, 14, 22] as const;
const LOOSE_BRIGHT = [1, 0.84, 0.7, 0.58, 0.46, 0.36] as const;
const BEHIND = [1.5, 10.5, 19.5, 25.5] as const;
const SWELL_BEHIND = [1.5, 9.5, 17.5, 25.5] as const;
const OPENED = [0.8, 0.86, 0.92, 0.8] as const;

export const SWAY: readonly Sway[] = byTime(
  swayed(54, SWELL, ARCHED, { settles: true }),
  swayed(64, COMING, RISING, { settles: true }).map((note, turn) =>
    turn === 0 ? { ...note, step: at(64, HOLE_END), len: 7.4, openings: [{ at: 3, bright: 0.5 }, { at: 7, bright: 0.58 }] } : note,
  ),
  swayed(66, GOING, SINKING, { settles: true }),
  swayed(68, COMING, RISING, { settles: true }),
  swayed(70, GOING, SINKING, { settles: true }),
  swayed(72, COMING, RISING, { settles: true }),
  swayed(74, GOING, SINKING, { settles: true }),
  swayed(76, COMING, RISING, { bars: [0] }),
  swayed(77, LOOSE, LOOSE_BRIGHT),
  swayed(160, BEHIND, OPENED, { vel: 0.8 }).map((note, turn) => (turn === 0 ? { ...note, step: at(160, HOLE_END), len: 7.4, openings: [{ at: 2.5, bright: 0.86 }] } : note)),
  swayed(162, BEHIND, OPENED, { vel: 0.8, bars: [0] }),
  swayed(164, BEHIND, OPENED, { vel: 0.8 }),
  swayed(166, BEHIND, OPENED, { vel: 0.8, bars: [0] }),
  swayed(168, SWELL_BEHIND, OPENED, { vel: 0.8 }),
  swayed(170, SWELL_BEHIND, OPENED, { vel: 0.8, bars: [0] }),
  swayed(172, BEHIND, OPENED, { vel: 0.8, bars: [0] }),
);

export const SWAY_NOTES: readonly Note[] = SWAY.flatMap(({ step, len, vel, openings, settling }) =>
  openings.map((opening, index) => ({
    step: step + opening.at,
    len: (openings[index + 1]?.at ?? len) - opening.at,
    midi: midi("F1"),
    vel: vel * (0.4 + 0.6 * opening.bright),
    tag: settling && index === openings.length - 1 ? "settle" : "sway",
  })),
);

export type Low = Note & { tag: string; settling: boolean };

const apart = (notes: readonly Low[]): Low[] =>
  notes
    .filter((note, index) => notes[index - 1]?.step !== note.step)
    .map((note, index, kept) => ({ ...note, len: Math.min(note.len, (kept[index + 1]?.step ?? Number.POSITIVE_INFINITY) - note.step - 0.2) }));

export const SUB: readonly Low[] = apart(byTime(
  BEATS.filter((beat) => isGrowl(beat.timbre) || isBlast(beat.timbre)).map(
    ({ step, len, vel, timbre }): Low => ({
      step,
      len: Math.max(1.4, Math.min(step >= at(160) && step < TOGETHER.to ? Math.max(len, 4.4) : len, untilBarLine(step) - 0.6)),
      midi: midi("F1"),
      vel,
      tag: SETTLING.has(timbre) ? "settle" : "sub",
      settling: SETTLING.has(timbre),
    }),
  ),
  BEATS.filter((beat) => beat.timbre === "boom" && beat.step >= at(32)).map(
    ({ step, vel }): Low => ({ step, len: 11, midi: midi("F1"), vel, tag: "sub", settling: false }),
  ),
  SWAY.filter(({ step }) => step < at(128)).map(({ step, len, vel, settling }): Low => ({ step, len: len - 0.4, midi: midi("F1"), vel: step < at(64) ? vel : 0.52, tag: settling ? "settle" : "sub", settling: false })),
));

export type Zeno = { step: number; stage: number; count: number; vel: number };

const HALVING = [
  [16, 7],
  [8, 8],
  [4, 8],
  [2, 8],
  [1, 4],
  [0.5, 8],
] as const;

export const ZENO: readonly Zeno[] = (() => {
  const out: Zeno[] = [];
  let step = at(112);
  let count = 0;
  HALVING.forEach(([gap, times], stage) => {
    for (let index = 0; index < times; index += 1) {
      out.push({ step, stage, count, vel: Math.min(1, 0.52 + stage * 0.08 + (index / times) * 0.06) });
      step += gap;
      count += 1;
    }
  });
  if (step !== at(126, 8)) throw new Error("加速の着地がずれています: " + String(step - at(126, 8)));
  return out;
})();

export type Fill = { to: number; unit: number; by: "rim" | "drum" | "hull"; vel: number };

export const FILLS: readonly Fill[] = [
  { to: 40, unit: 0.5, by: "rim", vel: 0.95 },
  { to: 47, unit: 2, by: "drum", vel: 1 },
  { to: 64, unit: 1, by: "drum", vel: 0.95 },
  { to: 79, unit: 2, by: "rim", vel: 0.9 },
  { to: 88, unit: 0.5, by: "rim", vel: 0.95 },
  { to: 95, unit: 1, by: "drum", vel: 1 },
  { to: 143, unit: 2, by: "hull", vel: 1 },
  { to: 152, unit: 0.5, by: "rim", vel: 0.95 },
  { to: 160, unit: 1, by: "hull", vel: 0.95 },
  { to: 175, unit: 2, by: "hull", vel: 1 },
];

export const fillHits = (by: Fill["by"]): Hit[] => FILLS.filter((fill) => fill.by === by).flatMap((fill) => loosen(fill.to, { unit: fill.unit, vel: fill.vel, softer: 0.93 }));

export const KNOCKS: readonly Hit[] = DROPS.map((bar) => knockAt(TRACK, bar));

const F3 = midi("F3");
const F4 = midi("F4");
export const ASK_BREAK = ask(at(108), F4, { unit: 2, fall: 12, hold: 5, vel: 0.85 });
export const ASK_STILL = ask(at(143), F4, { unit: 1, fall: 12, hold: 3, vel: 0.8 });
export const ASK_LAST = ask(at(ASKED), F3, { unit: 2, fall: 12, hold: 6, vel: 0.9 });

export type Writing = { step: number; until: number; vel: number };

export const WRITING: readonly Writing[] = [
  { step: at(6, 10), until: at(8), vel: 0.55 },
  ...HOLES.map((bar) => ({ step: at(bar, 1.7), until: at(bar, HOLE_END - 0.2), vel: 1 })),
  ...STILL.filter((bar) => bar !== 143).map((bar) => ({ step: at(bar, 3), until: at(bar, 15.4), vel: 0.8 })),
];

export const LAST_WRITING: Writing = { step: at(189, 6), until: at(192) + 60, vel: 0.9 };

export const DAY_STROKES: readonly Hit[] = Array.from({ length: 8 }, (_, day) => ({ step: dayAt(day + 1), vel: 0.8, tag: "day", free: true }));

const inHole = (step: number): boolean => HOLES.some((bar) => step > at(bar) && step < at(bar, HOLE_END));
const inStill = (step: number): boolean => STILL.some((bar) => step > at(bar) && step < at(bar + 1));
const inFill = (step: number): boolean => FILLS.some((fill) => step > at(fill.to) - 16 * fill.unit && step < at(fill.to));
const inDrop = (step: number): boolean => (step >= at(32) && step < at(96)) || (step >= at(128) && step < at(DRUMS_END));
const beating = (step: number): boolean => inDrop(step) && !inHole(step) && !inStill(step);
const flowing = (step: number): boolean => beating(step) && !inFill(step);

const everyBar = <T>(from: number, to: number, make: (bar: number) => readonly T[]): T[] =>
  Array.from({ length: to - from }, (_, index) => make(from + index)).flat();

const hit = (bar: number, step: number, vel: number, tag?: string): Hit =>
  tag === undefined ? { step: at(bar, step), vel } : { step: at(bar, step), vel, tag };

const sixteen = Array.from({ length: 16 }, (_, step) => step);

const extraKicks = (bar: number): readonly (readonly [number, number])[] => {
  const second = bar % 2 === 1;
  const turn = Math.floor(bar / 2) % 4;
  if (bar < 40) return second && turn % 2 === 1 ? [[14, 0.7]] : [];
  if (bar < 48) return second ? (turn % 2 === 1 ? [[14, 0.7]] : []) : [[11, 0.72]];
  if (bar < 64) return second ? [[6, 0.75]] : [[14, 0.7]];
  if (bar < 80) return second ? [[11, 0.68]] : [[10, 0.7]];
  if (bar < 96) return second ? [[3, 0.7], [14, 0.75]] : [[11, 0.75]];
  if (bar < 144) return bar % 4 === 3 ? [[10, 0.75], [13, 0.8]] : bar % 4 === 1 ? [[11, 0.7]] : [];
  if (bar < 160) return second ? [[13, 0.75]] : [[6, 0.7], [11, 0.7]];
  if (bar < 176) return second ? [[5, 0.7], [14, 0.8]] : [[10, 0.75]];
  return second ? [[14, 0.7]] : [];
};

export const KICK: readonly Hit[] = everyBar(24, DRUMS_END, (bar) => [
  hit(bar, 0, bar < 32 ? 0.82 : 1),
  ...(bar < 32 ? [] : extraKicks(bar).map(([step, vel]) => hit(bar, step, vel))),
]).filter(({ step }) => step < at(30) || flowing(step));

export const SNARE: readonly Hit[] = everyBar(16, DRUMS_END, (bar) => [hit(bar, 8, bar < 24 ? 0.6 : bar < 32 ? 0.8 : 1)]).filter(
  ({ step }) => step < at(30) || flowing(step),
);

const answering = (bar: number): boolean => bar >= 144 && bar < 160;
const inPhrase = (bar: number, step: number): number => at(bar % 2, step);
const HULL_HITS: ReadonlySet<number> = new Set(beatsOf("hull").map(({ step }) => step));
const afterHull = (bar: number, step: number): number => [1, 2].find((gap) => HULL_HITS.has(at(bar, step) - gap)) ?? 0;

const GHOST_RANKS: ReadonlyArray<readonly [step: number, vel: number, rank: number]> = [
  [14, 0.42, 0.15],
  [5, 0.36, 0.3],
  [11, 0.4, 0.45],
  [2, 0.3, 0.6],
  [15, 0.34, 0.75],
  [6, 0.3, 0.88],
];

const echoes = (bar: number): Hit[] =>
  sixteen.flatMap((step) => {
    const gap = afterHull(bar, step);
    if (gap === 1) return [hit(bar, step, 0.56, "ghost")];
    if (gap === 2 && speed(bar) >= 0.4) return [hit(bar, step, 0.36, "ghost")];
    return speed(bar) >= 0.7 && inPhrase(bar, step) === 31 ? [hit(bar, step, 0.42, "ghost")] : [];
  });

export const GHOST: readonly Hit[] = everyBar(32, DRUMS_END, (bar) =>
  answering(bar) ? echoes(bar) : GHOST_RANKS.filter(([step, , rank]) => speed(bar) >= rank && !(bar % 2 === 0 && step === 5)).map(([step, vel]) => hit(bar, step, vel, "ghost")),
).filter(({ step }) => flowing(step));

const HAT_RANKS = [0.3, 0.95, 0.05, 0.7, 0.3, 0.95, 0.05, 0.8, 0.45, 0.95, 0.05, 0.7, 0.3, 0.9, 0.1, 0.6] as const;
const HAT_LEVELS = [0.62, 0.3, 0.86, 0.4, 0.6, 0.32, 0.9, 0.42, 0.5, 0.3, 0.86, 0.4, 0.6, 0.34, 0.92, 0.46] as const;

const between = (bar: number): Hit[] =>
  sixteen.flatMap((step) => {
    const place = inPhrase(bar, step) % 3;
    if (place === 0 || step === 8) return [];
    if (place === 2) return [hit(bar, step, step % 8 === 7 ? 0.94 : 0.88, "plate")];
    return speed(bar) >= 0.35 && afterHull(bar, step) !== 1 ? [hit(bar, step, 0.4)] : [];
  });

export const HAT: readonly Hit[] = [
  ...everyBar(20, 30, (bar) => [2, 6, 10, 14].map((step) => hit(bar, step, 0.4 + (bar - 20) * 0.03))),
  ...everyBar(32, DRUMS_END, (bar) =>
    answering(bar) ? between(bar) : HAT_RANKS.flatMap((rank, step) => (Math.max(speed(bar), 0.32) >= rank ? [hit(bar, step, HAT_LEVELS[step]!)] : [])),
  ).filter(({ step }) => flowing(step)),
];

export const SHAKER: readonly Hit[] = [
  ...everyBar(24, 30, (bar) => sixteen.map((step) => hit(bar, step, (at(bar, step) % 3 === 0 ? 0.62 : 0.3) * (0.6 + (bar - 24) * 0.07)))),
  ...everyBar(40, DRUMS_END, (bar) =>
    bar < 128 && speed(bar) <= 0.35 && bar % 16 <= 8
      ? []
      : sixteen.map((step) => hit(bar, step, (at(bar % 2, step) % 3 === 0 ? 0.7 : 0.35) * (0.7 + 0.3 * speed(bar)))),
  ).filter(({ step }) => flowing(step) && (step < at(96) || (step >= at(132) && step < at(144)) || step >= at(152))),
];

const NINE_IN_TWO_BARS = Array.from({ length: 9 }, (_, index) => Math.floor((index * 32) / 9));

export const ICE_TICK: readonly Hit[] = [
  ...[20, 22, 24, 26, 28].flatMap((bar) => NINE_IN_TWO_BARS.filter((_, index) => index % 2 === 1).map((step) => hit(bar, step, 0.42, "tick"))),
  ...Array.from({ length: 74 }, (_, index) => 36 + index * 2).flatMap((bar) =>
    NINE_IN_TWO_BARS.flatMap((step, index) =>
      step % 8 === 0 || (index * (bar < 128 ? 5 : 7) + bar / 2) % (bar < 128 ? 4 : 3) === 0
        ? []
        : [hit(bar, step, 0.46 + 0.12 * ((index + bar / 2) % 3), "tick")],
    ),
  ).filter(({ step }) => flowing(step)),
];

export const CRASH: readonly Hit[] = [32, 48, 64, 80, 128, 144, 160, 176].map((bar) => hit(bar, 0, HOLES.includes(bar as 32) ? 1 : 0.78, "crash"));

export const UNDER: readonly Hit[] = [
  ...everyBar(1, 24, (bar) => [hit(bar, 0, 0.9), hit(bar, 8, 0.7), ...(bar % 2 === 1 ? [hit(bar, 11, 0.6)] : [])]),
  hit(31, 0, 0.9),
  ...everyBar(96, 126, (bar) => [hit(bar, 0, 0.9), hit(bar, 8, 0.7), ...(bar % 2 === 1 ? [hit(bar, 11, 0.6)] : [])]),
  ...everyBar(DRUMS_END, ASKED, (bar) => [hit(bar, 0, 0.9), hit(bar, 8, 0.7), ...(bar % 2 === 1 ? [hit(bar, 11, 0.6)] : [])]),
];
