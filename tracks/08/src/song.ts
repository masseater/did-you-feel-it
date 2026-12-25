import { join } from "node:path";
import {
  at,
  automate,
  byTime,
  clip,
  compress,
  db,
  defineSong,
  disperse,
  drive,
  duck,
  echo,
  eq,
  highpass,
  limit,
  lowpass,
  midi,
  mixInto,
  pitched,
  produce,
  reverb,
  sample,
  scale,
  seated,
  STEPS_PER_BAR,
  stereo,
  sum,
  transient,
  voiceLine,
  within,
  without,
  type EqMove,
  type Grid,
  type Hit,
  type Part,
  type Return,
  type Stem,
  type Stereo,
} from "../../../common/src/index.ts";
import * as score from "./arrange.ts";
import { amp, ASSETS, blow, bowed, organ, pluck, strum, type Player } from "./band.ts";
import { behindWalls, brassy, deep, foghorn, park, speak, talk } from "./bass.ts";
import { cues, cupboard, stamps, type Cue } from "./crowd.ts";
import { clapHit, crashHit, glueKit, hands, kickSound, kit, oneShots, openHat, rideHit, smash, snareSound, tightHat } from "./drums.ts";
import type { Chant } from "./first.ts";
import { faxLine, footsteps, lastSteps, teacups, throughWall } from "./indoors.ts";
import * as maker from "./maker.ts";
import { BPM, END, GRID, holeEnd, HOLES, KNOCKED, PLAN, STOPS, SUNG_ALONE, SUNG_LEAD } from "./score.ts";

const FIRST_DROP = 32;
const INDOORS = 64;
const REBUILD = 88;
const SECOND_DROP = 96;

const CONSONANT = 1.5;
type Quiet = { air?: number; holeDb?: number };
const still = (grid: Grid, name: string, { air = 12, holeDb }: Quiet = {}): Float32Array => {
  const hole = holeDb === undefined ? 0 : db(holeDb);
  const windows = [
    ...score.AIR_BARS.map((bar) => [at(bar, air), at(bar + 1) - (name === "crowd" && bar + 1 === SUNG_ALONE ? CONSONANT : 0), 0] as const),
    ...KNOCKED.map((bar) => [at(bar - 1, 5), at(bar), 0] as const),
    ...HOLES.map((bar) => [at(bar, 1.5), holeEnd(bar), hole] as const),
    ...STOPS.filter(({ kept }) => !kept.includes(name)).map(({ from, to }) => [from + 1.5, to, hole] as const),
  ].toSorted((first, second) => first[0] - second[0]);
  const points: Array<readonly [number, number]> = [[0, 1]];
  for (const [from, to, floor] of windows) points.push([from, 1], [from + 0.35, floor], [to - 0.05, floor], [to, 1]);
  return automate(grid, points);
};

const DROPPED = [[FIRST_DROP, INDOORS], [SECOND_DROP, 144], [160, END]] as const;
const CHORUSES = [[48, INDOORS], [128, 144], [160, END]] as const;
const ALONE = [SUNG_ALONE - CONSONANT / STEPS_PER_BAR, SUNG_ALONE + 1] as const;
const THINNED = [[FIRST_DROP, INDOORS], [SECOND_DROP, ALONE[0]], [ALONE[1], 144], [160, END]] as const;
const during = (grid: Grid, ranges: ReadonlyArray<readonly [number, number]>, inside: number, outside: number): Float32Array =>
  automate(grid, [[0, outside], ...ranges.flatMap(([from, to]): Array<readonly [number, number]> => [[at(from) - 0.2, outside], [at(from), inside], [at(to) - 0.2, inside], [at(to), outside]])]);

const SLAMMED: Record<string, readonly [kickDb: number, snareDb: number]> = {
  horns: [5, 8],
  skank: [4, 7],
  crowd: [6, 10],
  growl: [6, 10],
  flats: [6, 10],
  foghorn: [6, 10],
  speech: [4, 8],
  shelves: [6, 10],
  stage: [6, 10],
  hall: [6, 10],
  slap: [6, 10],
};
const struckThrough = (grid: Grid, name: string): Float32Array | undefined => {
  const depth = SLAMMED[name];
  if (depth === undefined) return undefined;
  const drums = name === "crowd" ? UNDER_SONG : DRUMS;
  const inDrops = (hits: readonly Hit[]): Hit[] => DROPPED.flatMap(([from, to]) => within(hits, from, to));
  return pumped(grid, depth[0], depth[1], 100, { kick: inDrops(drums.kick), snare: inDrops(drums.snare) });
};
type Levels = ReadonlyArray<readonly [bar: number, db: number]>;
const stepped = (grid: Grid, levels: Levels): Float32Array =>
  automate(grid, levels.flatMap(([bar, level], index): Array<readonly [number, number]> => (index === 0 ? [[at(bar), level]] : [[at(bar) - 0.2, levels[index - 1]![1]], [at(bar), level]]))).map(db);

const SCENES: Levels = [
  [0, -0.7], [8, -0.5], [16, -1], [24, -1.8], [32, -2.4], [64, -0.9], [72, -0.7], [80, -1], [88, -3.8], [96, -2.4], [144, -0.7], [152, -3.3], [160, -2.4], [END, -1],
];
const TALKERS: Levels = [[0, 0], [32, -2.2], [40, -2.5], [64, 0], [96, -4.1], [104, -2.8], [120, -3.8], [128, -2.2], [144, 0], [160, -2.8], [168, -4.5], [END, 0]];
const TURNS: Record<string, Levels> = {
  sub: [[0, 0.9], [32, -0.8], [40, -1], [48, -0.7], [56, -1.1], [64, 0.9], [96, -2.2], [104, -1.2], [128, -0.9], [136, -1.2], [144, 0.9], [160, -1], [168, -1.6], [END, 0.9]],
  growl: [[0, 0], [32, -2.2], [40, -2.5], [48, -1.8], [56, -4.5], [64, 0], [96, -2.8], [128, -2.2], [136, -4.5], [144, 0], [160, -2.8], [END, 0]],
  flats: TALKERS,
  foghorn: TALKERS,
  speech: [[0, 0], [112, -3.1], [120, -3.3], [128, 0]],
  hats: [[0, 0], [32, -1.3], [40, -0.7], [48, -1.3], [64, 0], [96, -3.4], [104, -3], [120, -2.7], [128, -1.3], [144, 0], [160, -1.4], [168, -3.4], [END, 0]],
  break: [[0, 0], [40, 9.6], [48, 0], [56, 8.7], [64, 0], [120, 6.7], [128, 0], [136, 9], [144, 0]],
  horns: [[0, 0], [32, -1.3], [56, -1], [64, 0], [96, -1.3], [128, -1.6], [136, -1.2], [144, 0], [160, -1.8], [168, -2.4], [END, 0]],
  skank: [[0, 0], [32, -1.3], [56, -3.8], [64, 0], [96, -1.3], [128, -1.6], [136, -2.7], [144, 0], [160, -1.8], [168, -2.4], [END, 0]],
};
const RIDDEN: Levels = [[0, -13], [40, -2], [48, -13], [56, -6], [64, -13], [120, -5], [128, -13], [136, -6], [144, -13]];
const settle = (audio: Stereo, grid: Grid, name: string, quiet?: Quiet): Stereo => {
  const slam = struckThrough(grid, name);
  const calm = scale(audio, still(grid, name, quiet));
  return slam === undefined ? calm : scale(calm, slam);
};

const LOUD: Record<string, Quiet | undefined> = { voice: undefined, hand: undefined, crowd: { air: 12.4 }, feet: { holeDb: -14 } };
const quieted = (stems: Record<string, Stem>): Record<string, Stem> =>
  Object.fromEntries(
    Object.entries(stems).map(([name, stem]): [string, Stem] => {
      return [
        name,
        {
          ...stem,
          insert: (audio, context) => {
            const turns = TURNS[name];
            const made = scale(stem.insert?.(audio, context) ?? audio, stepped(context.grid, SCENES));
            const turned = turns === undefined ? made : scale(made, stepped(context.grid, turns));
            return name in LOUD && LOUD[name] === undefined ? turned : settle(turned, context.grid, name, LOUD[name]);
          },
        },
      ];
    }),
  );
const settledRooms = (returns: Record<string, Return>): Record<string, Return> =>
  Object.fromEntries(
    Object.entries(returns).map(([name, room]): [string, Return] => [
      name,
      { ...room, process: (audio, context) => settle(room.process(audio, context), context.grid, name, { holeDb: -8 }) },
    ]),
  );

const STAGE: ReadonlyArray<readonly [number, number]> = [
  [0, -6.5], [at(4), -6.5], [at(4), -5.5], [at(8), -5.5], [at(8), -5], [at(16), -5], [at(16), -4], [at(28), -4], [at(29), -2.5], [at(32) - 0.2, -2.5], [at(32), 0],
  [at(REBUILD), 0], [at(REBUILD), -5], [at(93), -2.5], [at(95), -2.5], [at(SECOND_DROP) - 0.2, -2.5], [at(SECOND_DROP), 0],
  [at(144), 0], [at(144), -2.4], [at(152), -4.4], [at(156), -3.9], [at(160) - 0.2, -3], [at(160), 0],
];
const staged = (audio: Stereo, grid: Grid): Stereo => scale(audio, automate(grid, STAGE).map(db));

const CROWDED: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [at(16), 0], [at(16), -2], [at(24), -2], [at(24), 0], [at(48), 0], [at(48), -4], [at(56), -4], [at(56), -3.2], [at(INDOORS), -3.2], [at(INDOORS), 0], [at(112), 0], [at(112), 1.5], [at(120), 1.5], [at(120), 2.2], [at(124), 2.2], [at(124), 0], [at(SUNG_ALONE, -CONSONANT), 0], [at(SUNG_ALONE, -CONSONANT), 8], [at(SUNG_ALONE + 1) - 0.2, 8], [at(SUNG_ALONE + 1), -4.5], [at(136), -4.5], [at(136), -3.5], [at(144), -3.5], [at(144), 0],
  [at(152, -CONSONANT), 0], [at(152, -CONSONANT), 7], [at(154, -CONSONANT), 7], [at(154, -CONSONANT), 10.5], [at(156, -CONSONANT), 10.5], [at(156, -CONSONANT), 7], [at(158, -CONSONANT), 7], [at(158, -CONSONANT), 4.5], [at(159), 4.5], [at(159), 0],
  [at(160), 0], [at(160), -4.5], [at(END), -4.5], [at(END), 0],
];

const airborne = (grid: Grid, bars: readonly number[]): Float32Array =>
  automate(grid, [[0, 1], ...bars.flatMap((bar): Array<readonly [number, number]> => [[at(bar, 12), 1], [at(bar, 12.35), 0], [at(bar + 1, -0.05), 0], [at(bar + 1), 1]])]);

const trumpets: Player[] = [
  { folder: "trumpet", pan: -0.28, lateMs: 0, cents: 3 },
  { folder: "trumpet", pan: 0.34, lateMs: 9, cents: -6, borrow: 1, gainDb: -2 },
  { folder: "trumpet", pan: -0.55, lateMs: 15, cents: 9, borrow: -1, gainDb: -6, dark: 0.7 },
];
const altos: Player[] = [
  { folder: "alto", pan: 0.5, lateMs: 5, cents: -4 },
  { folder: "alto", pan: 0.15, lateMs: 13, cents: 8, borrow: 1, gainDb: -4 },
];
const trombones: Player[] = [
  { folder: "trombone", pan: -0.1, lateMs: 4, cents: -3 },
  { folder: "trombone", pan: 0.45, lateMs: 14, cents: 7, borrow: 1, gainDb: -3 },
];
const chorale: Player[] = [
  { folder: "trombone", pan: -0.35, lateMs: 6, cents: -5, dark: 0.32 },
  { folder: "trombone", pan: 0.35, lateMs: 21, cents: 6, borrow: 1, gainDb: -2, dark: 0.28 },
];

const drumPart = (stem: string, events: readonly Hit[], render: (grid: Grid, events: readonly Hit[]) => Stereo): Part => ({
  stem,
  kind: "drum",
  events,
  render: ({ grid }) => render(grid, events),
});

const ROLLS = [[28, 30], [90, 93], [156, 159]] as const;
const rollPitch = (hit: Hit): number => {
  const roll = ROLLS.find(([from, to]) => hit.step >= at(from) && hit.step < at(to));
  return roll === undefined ? 0 : ((hit.step - at(roll[0])) / at(roll[1] - roll[0])) * 6.5;
};

const snares = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const groups = new Map<string, Hit[]>();
  for (const hit of events) {
    const key = (hit.step < at(SECOND_DROP - 1) ? "1" : "2") + "/" + String(rollPitch(hit));
    groups.set(key, [...(groups.get(key) ?? []), hit]);
  }
  for (const [key, group] of groups) {
    const [night, semitones] = key.split("/").map(Number);
    mixInto(out, oneShots(grid, group, pitched(snareSound(night === 1 ? 1 : 2), semitones!), { rangeDb: 20 }), 0);
  }
  return out;
};

const lengthOf = (name: string): number => (name.startsWith("whoa") ? GRID.sec(68) : name.startsWith("caused") ? GRID.sec(21) : name.startsWith("everyone") ? GRID.sec(19) : 0.75);
const cueOf = (grid: Grid) => (chant: Chant): Cue => {
  const skipped = grid.sec(chant.skip ?? 0);
  return { step: chant.step - SUNG_LEAD, name: chant.name, from: skipped, sec: lengthOf(chant.name) - skipped, gainDb: (chant.vel - 1) * 20, outSec: 0.08 };
};
const alone = ({ step }: Chant): boolean => step === at(SUNG_ALONE);
const sung = (grid: Grid, list: readonly Chant[]): Stereo =>
  sum(
    eq(cues(grid, list.filter((chant) => !alone(chant)).map(cueOf(grid)), "chant"), [
      { kind: "bell", hz: 330, db: -2.5, q: 0.9 },
      { kind: "bell", hz: 2300, db: 3.5, q: 0.7 },
      { kind: "highShelf", hz: 4200, db: 6 },
    ]),
    cues(grid, list.filter(alone).map(cueOf(grid)), "chant"),
  );

const CHEERS: readonly Cue[] = [
  { step: 0, name: "cheer-c", from: 0.4, sec: 7.5, gainDb: -22, inSec: 0.05, outSec: 3 },
  { step: at(4), name: "cheer-a", from: 1, sec: 6, gainDb: -17, inSec: 0.04, outSec: 3 },
  { step: at(8), name: "yay", from: 0.3, sec: 6.5, gainDb: -14, inSec: 0.03, outSec: 3 },
  { step: at(16), name: "cheer-b", from: 0.5, sec: 11, gainDb: -13, inSec: 0.03, outSec: 4 },
  { step: at(24), name: "cheer-c", from: 0.6, sec: 6, gainDb: -11, inSec: 0.03, outSec: 3 },
  { step: at(32), name: "yell-a", from: 0.2, sec: 4, gainDb: -10, inSec: 0.01, outSec: 2.6 },
  { step: at(40), name: "yell-b", from: 0.2, sec: 3.4, gainDb: -13, inSec: 0.01, outSec: 2.4 },
  { step: at(48), name: "yell-a", from: 1, sec: 5, gainDb: -10, inSec: 0.01, outSec: 3 },
  { step: at(56), name: "cheer-b", from: 9, sec: 6, gainDb: -14, inSec: 0.05, outSec: 3 },
  { step: at(96), name: "yell-a", from: 0.2, sec: 4, gainDb: -9, inSec: 0.01, outSec: 2.6 },
  { step: at(104), name: "yell-b", from: 0.2, sec: 3.4, gainDb: -12, inSec: 0.01, outSec: 2.4 },
  { step: at(112), name: "cheer-b", from: 2.5, sec: 6, gainDb: -13, inSec: 0.02, outSec: 3 },
  { step: at(SUNG_ALONE + 1), name: "yell-a", from: 0.8, sec: 5, gainDb: -9, inSec: 0.01, outSec: 3 },
  { step: at(136), name: "cheer-a", from: 2, sec: 9, gainDb: -13, inSec: 0.05, outSec: 3 },
  { step: at(144), name: "cheer-b", from: 2.6, sec: 14, gainDb: -12, inSec: 0.02, outSec: 7 },
  { step: at(152), name: "cheer-c", from: 0.4, sec: 6, gainDb: -18, inSec: 0.5, outSec: 2 },
  { step: at(156), name: "cheer-a", from: 1, sec: 4.6, gainDb: -13, inSec: 1, outSec: 0.2 },
  { step: at(160), name: "yell-a", from: 0.2, sec: 4, gainDb: -8, inSec: 0.01, outSec: 2.6 },
  { step: at(168), name: "yay", from: 0.2, sec: 6, gainDb: -10, inSec: 0.01, outSec: 3 },
  { step: at(END + 1, 4), name: "yell-a", from: 0.9, sec: 3.4, gainDb: -7, inSec: 0.3, outSec: 2.4 },
  { step: at(END + 1, 4), name: "cheer-b", from: 2.4, sec: 4.6, gainDb: -8, inSec: 0.5, outSec: 3.4 },
];

const ROARS = [
  { from: 28, ducked: at(29, 8), to: at(31, 5) },
  { from: 90, ducked: at(93), to: at(95, 5) },
] as const;
const swell = (grid: Grid): Stereo => {
  const bed = cues(
    grid,
    ROARS.map(({ from, to }, index): Cue => ({ step: at(from), name: "roar", from: 0.3 + index * 0.8, sec: grid.sec(to - at(from)), gainDb: 0, inSec: 2, outSec: 0.01, loop: true })),
  );
  const open = ROARS.flatMap(({ from, ducked, to }): Array<readonly [number, number]> => [[at(from), 500], [ducked, 2600], [to, 9000]]);
  const gain = ROARS.flatMap(({ from, ducked, to }): Array<readonly [number, number]> => [
    [at(from), 0.05], [ducked, 0.42], [ducked + 1, 0.12], [to - 6, 0.16], [to, 0.75], [to + 0.1, 0],
  ]);
  return scale(lowpass(bed, automate(grid, open), 12), automate(grid, gain));
};

const LINES = [
  { step: at(29, 9), name: "did-others-nearby-feel-it", gainDb: 0 },
  { step: at(78, 9), name: "did-others-nearby-feel-it", gainDb: -2 },
  { step: at(93), name: "everyone-or-almost-everyone-felt-it", gainDb: 1 },
] as const;
const spoken = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const line of LINES) mixInto(out, voiceLine(line.name), grid.sample(line.step), { gain: db(line.gainDb) });
  return out;
};

const SPOKEN_CLEARLY = [
  { kind: "bell", hz: 420, db: -2.5, q: 0.8 },
  { kind: "bell", hz: 1700, db: 4.5, q: 0.7 },
  { kind: "highShelf", hz: 3600, db: 3 },
] as const;
const TUNES = { "talk-1": ["A2", "A2", "C#3", "A2"].map(midi), "talk-3": ["A2", "A2", "G3", "E3"].map(midi) };

const floor = (grid: Grid, name: "towers" | "doubt", bar: number): Stereo => {
  const out = stereo(grid.length);
  mixInto(out, sample(join(ASSETS, "chant", name + ".wav")), grid.sample(at(bar) - SUNG_LEAD));
  return out;
};

const bite = (gainDb: number): EqMove => ({ kind: "bell", hz: 4200, db: gainDb, q: 0.7 });
const kickAndSnare = byTime(score.kick, score.snare);
const DRUMS = { kick: score.kick, snare: score.snare };
const UNDER_SONG = { kick: without(score.kick, SUNG_ALONE, SUNG_ALONE + 1), snare: score.snare };
const pumped = (grid: Grid, kickDb: number, snareDb: number, releaseMs = 70, drums = DRUMS): Float32Array => {
  const low = duck(grid, drums.kick, { depthDb: kickDb, attackMs: 2, holdMs: 28, releaseMs });
  const high = duck(grid, drums.snare, { depthDb: snareDb, attackMs: 2, holdMs: 22, releaseMs });
  return low.map((value, index) => Math.min(value, high[index]!));
};

const spring = (audio: Stereo): Stereo => {
  const boing = disperse(highpass(audio, 260, 12), 1100, 0.7, 48);
  const rung = echo(boing, { sec: 0.043, feedback: 0.62, pingPong: true, lowHz: 280, highHz: 3800, drive: 1.4 });
  return sum(rung, scale(echo(boing, { sec: 0.061, feedback: 0.55, lowHz: 280, highHz: 3000 }), 0.7));
};

const strings = { stem: "skank", kind: "note" } as const;
const outdoors = (hits: readonly Hit[]): Hit[] => without(hits, INDOORS, REBUILD);
const kitchen = (hits: readonly Hit[]): Hit[] => [...within(hits, INDOORS, SECOND_DROP), ...within(hits, END, END + 6)];
const drops = (hits: readonly Hit[]): Hit[] => [...within(hits, 0, INDOORS), ...within(hits, SECOND_DROP, END)];

export default defineSong({
  track: 8,
  title: "Caused by Dancing",
  bpm: BPM,
  sections: PLAN,
  tailSec: 1.5,
  parts: {
    kick: drumPart("kick", score.kick, (grid, events) => oneShots(grid, events, kickSound(), { rangeDb: 14 })),
    snare: drumPart("snare", score.snare, snares),
    hat: drumPart("hats", score.hat, (grid, events) => scale(oneShots(grid, events, tightHat(), { rangeDb: 20, drift: 0.4 }), db(-9))),
    openhat: drumPart("hats", score.open, (grid, events) => scale(oneShots(grid, events, openHat(), { rangeDb: 14 }), db(-9))),
    ride: drumPart("hats", score.ride, (grid, events) => scale(oneShots(grid, events, rideHit(), { rangeDb: 16, drift: 0.12 }), stepped(grid, RIDDEN))),
    crash: drumPart("hats", byTime(score.crash, score.returnCrash), (grid) =>
      scale(sum(oneShots(grid, score.crash, crashHit(), { rangeDb: 14 }), oneShots(grid, score.returnCrash, crashHit(), { rangeDb: 14 })), db(-7)),
    ),
    clap: drumPart("clap", score.clap, (grid, events) =>
      sum(
        scale(oneShots(grid, without(events, 24, 29), clapHit(), { rangeDb: 16 }), db(-6)),
        scale(oneShots(grid, within(events, 24, 29), [hands(140, 0), hands(140, 1), hands(140, 2)], { rangeDb: 16 }), db(-1)),
      ),
    ),
    fill: drumPart("fill", maker.fills, maker.fillSound),
    knock: { stem: "hand", kind: "drum", events: maker.knock, render: ({ grid }) => scale(oneShots(grid, maker.knock, maker.knockSound(), { rangeDb: 10 }), db(-5)) },
    needle: { stem: "hand", kind: "fx", events: maker.writing, render: ({ grid }) => maker.writingSound(grid) },
    question: { stem: "hand", kind: "note", events: maker.lastQuestion, render: ({ grid }) => seated(maker.asked(grid, maker.lastQuestion, { darkHz: 2400, releaseSec: 0.11 }), { roomDb: -7 }) },
    skakit: drumPart("kit", within(score.band, 0, FIRST_DROP), (grid, events) => glueKit(kit(grid, events))),
    break: drumPart("break", within(score.band, FIRST_DROP, END + 1), (grid, events) => smash(kit(grid, events))),
    sub: { stem: "sub", kind: "note", events: score.sub, render: ({ grid }) => deep(grid, score.sub) },
    dubbass: { stem: "dubbass", kind: "note", events: score.dubBass, render: ({ grid }) => sum(deep(grid, score.dubBass), scale(pluck(grid, score.dubBass), db(-2))) },
    growl: { stem: "growl", kind: "note", events: score.growl, render: ({ grid }) => park(talk(grid, score.growl)) },
    flats: { stem: "flats", kind: "note", events: score.flats, render: ({ grid }) => behindWalls(talk(grid, score.flats, { dry: 0.6 })) },
    foghorn: { stem: "foghorn", kind: "note", events: score.foghorn, render: ({ grid }) => brassy(foghorn(grid, score.foghorn)) },
    speech: { stem: "speech", kind: "note", events: score.talk, render: ({ grid }) => eq(brassy(speak(grid, score.phrases, TUNES)), SPOKEN_CLEARLY) },
    upright: { stem: "upright", kind: "note", events: score.upright, render: ({ grid }) => pluck(grid, score.upright) },
    trumpet: { stem: "horns", kind: "note", events: byTime(score.lead, score.answer.lead), render: ({ grid }) => sum(blow(grid, score.lead, trumpets), blow(grid, score.answer.lead, trumpets)) },
    alto: { stem: "horns", kind: "note", events: byTime(score.alto, score.answer.alto), render: ({ grid }) => scale(sum(blow(grid, score.alto, altos), blow(grid, score.answer.alto, altos)), db(-2)) },
    trombone: { stem: "horns", kind: "note", events: byTime(score.trombone, score.answer.trombone), render: ({ grid }) => sum(blow(grid, score.trombone, trombones), blow(grid, score.answer.trombone, trombones)) },
    guitar: { ...strings, events: score.guitar, render: ({ grid }) => amp(strum(grid, score.guitar, { folder: "guitar", spreadMs: 5, ringMs: 16, pan: -0.42 }), { gainDb: 9 }) },
    piano: { ...strings, events: score.piano, render: ({ grid }) => scale(strum(grid, score.piano, { folder: "piano", spreadMs: 1.5, ringMs: 22, pan: 0.38 }), db(-1)) },
    organ: { ...strings, events: score.organ, render: ({ grid }) => scale(organ(grid, score.organ), db(-7)) },
    feet: {
      stem: "feet",
      kind: "fx",
      events: outdoors(byTime(score.stamps, score.returned)),
      render: ({ grid }) => sum(stamps(grid, without(score.stamps, INDOORS, REBUILD)), stamps(grid, score.returned)),
    },
    chant: { stem: "crowd", kind: "fx", events: outdoors(score.chants), render: ({ grid }) => sung(grid, without(score.chants, INDOORS, REBUILD)) },
    cheer: { stem: "crowd", kind: "fx", render: ({ grid }) => highpass(cues(grid, CHEERS), 260, 12) },
    swell: { stem: "crowd", kind: "fx", render: ({ grid }) => swell(grid) },
    cups: { stem: "shelves", kind: "fx", events: drops(score.cups), render: ({ grid }) => cupboard(grid, drops(score.cups)) },
    kitchen: {
      stem: "kitchen",
      kind: "fx",
      events: kitchen(score.cups),
      render: ({ grid }) =>
        sum(
          cupboard(grid, kitchen(score.cups)),
          cues(grid, [
            { step: at(65), name: "shelf", from: 1, sec: 1.5, gainDb: 6, inSec: 0.01, outSec: 0.8 },
            { step: at(69), name: "shelf", from: 12.2, sec: 1.7, gainDb: 6, inSec: 0.01, outSec: 0.9 },
            { step: at(END + 1), name: "shelf", from: 22.2, sec: 1.8, gainDb: 6, inSec: 0.004, outSec: 1.1 },
          ]),
          cues(grid, [{ step: at(END + 1, 12), name: "88820", sec: 1.1, gainDb: -4, outSec: 0.3 }], "glass"),
        ),
    },
    teacups: { stem: "kitchen", kind: "note", events: score.teacups, render: ({ grid }) => teacups(grid, score.teacups) },
    wall: {
      stem: "wall",
      kind: "note",
      events: byTime(score.wallHorns, score.wallChords, score.wallBass),
      render: ({ grid }) => {
        const players = trumpets.slice(0, 2).map((player) => ({ ...player, pan: 0 }));
        return throughWall(
          grid,
          {
            band: sum(blow(grid, score.wallHorns, players), scale(strum(grid, score.wallChords, { folder: "guitar", spreadMs: 5, ringMs: 20 }), db(-3))),
            thump: sum(glueKit(kit(grid, score.wallKit)), pluck(grid, score.wallBass)),
          },
          {
            band: [[at(64), 900], [at(72), 700], [at(88), 500], [at(90), 1500], [at(92), 7000], [at(93), 14000]],
            thump: [[at(64), 260], [at(72), 170], [at(80), 170], [at(88), 220], [at(90), 700], [at(92), 5000], [at(93), 12000]],
          },
        );
      },
    },
    thud: { stem: "wall", kind: "fx", events: within(score.stamps, INDOORS, REBUILD), render: ({ grid }) => lowpass(stamps(grid, within(score.stamps, INDOORS, REBUILD)), 240, 24) },
    outside: { stem: "wall", kind: "fx", events: within(score.chants, INDOORS, REBUILD), render: ({ grid }) => lowpass(sung(grid, within(score.chants, INDOORS, REBUILD)), 900, 24) },
    floors: {
      stem: "floors",
      kind: "note",
      events: score.towers,
      render: ({ grid }) => sum(scale(floor(grid, "towers", 72), db(-6.2)), scale(bowed(grid, score.towers, { attackSec: 0.12, releaseSec: 0.2 }), db(7.5))),
    },
    doubt: {
      stem: "floors",
      kind: "note",
      events: score.doubt,
      render: ({ grid }) => sum(scale(floor(grid, "doubt", 80), db(-10)), scale(bowed(grid, score.doubt, { attackSec: 0.03, releaseSec: 0.2 }), db(10))),
    },
    stairs: { stem: "stairs", kind: "note", events: score.stairs, render: ({ grid }) => strum(grid, score.stairs, { folder: "piano", spreadMs: 0, ringMs: 90, pan: 0.1 }) },
    leaving: { stem: "stairs", kind: "fx", events: score.leaving, render: ({ grid }) => {
      const last = (hit: Hit): boolean => hit.tag === "loosen";
      return sum(scale(footsteps(grid, score.leaving.filter((hit) => !last(hit))), db(-3)), scale(lastSteps(grid, score.leaving.filter(last)), db(3)));
    } },
    fax: { stem: "fax", kind: "note", events: score.fax, render: ({ grid }) => faxLine(grid, score.fax, score.bursts) },
    asking: { stem: "dub", kind: "note", events: maker.midwayQuestion, render: ({ grid }) => maker.asked(grid, maker.midwayQuestion, { darkHz: 4200, releaseSec: 0.09 }) },
    thirds: { stem: "floors", kind: "note", events: maker.thirds, render: ({ grid }) => maker.thirdsSound(grid, chorale) },
    solo: { stem: "dub", kind: "note", events: score.solo, render: ({ grid }) => blow(grid, score.solo, trombones) },
    dubskank: {
      stem: "dub",
      kind: "note",
      events: score.dubSkank,
      render: ({ grid }) => sum(amp(strum(grid, score.dubSkank, { folder: "guitar", spreadMs: 6, ringMs: 18, pan: -0.3 }), { gainDb: 7 }), scale(organ(grid, score.dubSkank), db(-8))),
    },
    voice: { stem: "voice", kind: "fx", events: LINES.map(({ step }) => ({ step, vel: 1, free: step % 2 !== 0 })), render: ({ grid }) => spoken(grid) },
  },
  stems: quieted({
    kick: { gain: -2, insert: (audio, { grid }) => staged(eq(clip(audio, { ceilingDb: -0.5, softness: 0.3 }), [{ kind: "bell", hz: 170, db: -1.8, q: 0.8 }]), grid) },
    snare: { gain: -1.5, insert: (audio, { grid }) => staged(eq(audio, [{ kind: "bell", hz: 200, db: -1.8, q: 0.8 }]), grid), sends: { stage: -17 } },
    hats: { gain: 0.5, insert: (audio, { grid }) => staged(eq(highpass(audio, 300, 12), [{ kind: "bell", hz: 5000, db: 1, q: 0.8 }, { kind: "highShelf", hz: 9000, db: -2.6 }]), grid), sends: { stage: -26 } },
    clap: { gain: -5.2, insert: (audio, { grid }) => staged(audio, grid), sends: { stage: -14 } },
    kit: { gain: -5.5, insert: (audio, { grid }) => staged(eq(transient(audio, { attackDb: 2, sustainDb: 0 }), [{ kind: "bell", hz: 400, db: -2.5, q: 0.7 }]), grid), sends: { stage: -18 } },
    break: { gain: -14, insert: (audio, { grid }) => staged(scale(audio, duck(grid, kickAndSnare, { depthDb: 3, releaseMs: 50 })), grid), sends: { stage: -22 } },
    sub: { gain: -6, insert: (audio, { grid }) => scale(lowpass(audio, 180, 24), pumped(grid, 11, 5, 80)) },
    dubbass: { gain: -6, insert: (audio, { grid }) => scale(eq(drive(audio, { shape: "tube", gainDb: 5, trimDb: -3 }), [{ kind: "highCut", hz: 1800, slope: 12 }]), pumped(grid, 8, 2, 90)) },
    growl: { gain: 0.5, insert: (audio, { grid }) => scale(eq(audio, [{ kind: "bell", hz: 700, db: -4, q: 0.7 }, bite(3.2)]), pumped(grid, 6, 5)), sends: { stage: -24 } },
    flats: { gain: 2, insert: (audio, { grid }) => scale(eq(audio, [bite(2)]), pumped(grid, 6, 5)), sends: { stairwell: -11 } },
    foghorn: { gain: 1.5, insert: (audio, { grid }) => scale(eq(audio, [bite(3.2)]), pumped(grid, 6, 5)), sends: { stage: -20, hall: -26 } },
    speech: { gain: 1.5, insert: (audio, { grid }) => scale(eq(audio, [bite(2)]), pumped(grid, 4, 4)), sends: { stage: -22 } },
    upright: {
      gain: -3,
      insert: (audio, { grid }) =>
        staged(
          scale(
            eq(compress(drive(audio, { shape: "tube", gainDb: 5, trimDb: -3 }), { thresholdDb: -18, ratio: 3, attackMs: 12, releaseMs: 90, makeupDb: 3 }), [
              { kind: "bell", hz: 80, db: 2, q: 0.8 },
              { kind: "bell", hz: 900, db: 3, q: 0.9 },
              { kind: "highCut", hz: 5200, slope: 12 },
            ]),
            pumped(grid, 5, 1),
          ),
          grid,
        ),
    },
    horns: {
      gain: -3.2,
      insert: (audio, { grid }) => {
        const gentler = during(grid, CHORUSES, db(-1.2), 1);
        return staged(
          scale(
            eq(compress(drive(highpass(audio, 150, 12), { shape: "tube", gainDb: 4, trimDb: -2 }), { thresholdDb: -20, ratio: 2.5, attackMs: 9, releaseMs: 90, makeupDb: 3 }), [
              { kind: "bell", hz: 420, db: -2, q: 0.9 },
              { kind: "bell", hz: 2600, db: 1, q: 0.8 },
              { kind: "highShelf", hz: 7000, db: 2 },
              { kind: "bell", hz: 1200, db: -2.5, q: 0.8 },
            ]),
            pumped(grid, 2, 3).map((value, index) => value * gentler[index]!),
          ),
          grid,
        );
      },
      sends: { stage: -15, hall: -17 },
    },
    skank: {
      gain: -8,
      insert: (audio, { grid }) => staged(scale(scale(highpass(audio, 230, 24), pumped(grid, 2, 3)), during(grid, CHORUSES, db(-1), 1)), grid),
      sends: { stage: -16, slap: -15 },
    },
    feet: { gain: -5, insert: (audio, { grid }) => staged(highpass(audio, 32, 12), grid), sends: { hall: -16 } },
    crowd: {
      gain: -8,
      insert: (audio, { grid }) => {
        const near = highpass(audio, 200, 12);
        const thin = eq(near, [{ kind: "lowShelf", hz: 600, db: -5 }]);
        const lean = sum(
          scale(audio, during(grid, [ALONE], 1, 0)),
          scale(near, during(grid, [...THINNED, ALONE].toSorted((first, second) => first[0] - second[0]), 0, 1)),
          scale(thin, during(grid, THINNED, 1, 0)),
        );
        return staged(scale(scale(lean, pumped(grid, 2, 3, 70, UNDER_SONG)), automate(grid, CROWDED).map(db)), grid);
      },
      sends: { hall: -13 },
    },
    shelves: { gain: -14, sends: { stairwell: -14 } },
    kitchen: { gain: -11, sends: { stairwell: -9 } },
    wall: { gain: -4, insert: (audio, { grid }) => limit(scale(audio, airborne(grid, [67, 71])), { ceilingDb: -5.5, lookaheadMs: 3, releaseMs: 60 }), sends: { stairwell: -24 } },
    floors: { gain: -9, insert: (audio) => eq(highpass(audio, 90, 12), [{ kind: "bell", hz: 420, db: -2, q: 0.8 }]), sends: { hall: -9 } },
    stairs: { gain: -9, sends: { stairwell: -8 } },
    fax: { gain: -21, sends: { stairwell: -12 } },
    dub: {
      gain: -6,
      insert: (audio) => eq(compress(drive(highpass(audio, 180, 12), { shape: "tube", gainDb: 5, trimDb: -3 }), { thresholdDb: -20, ratio: 2.5, attackMs: 10, releaseMs: 120, makeupDb: 3 }), [{ kind: "highCut", hz: 7500, slope: 12 }]),
      sends: { tape: -7, spring: -14, hall: -16 },
    },
    fill: { gain: -7, insert: (audio, { grid }) => staged(audio, grid), sends: { stage: -13, hall: -20 } },
    hand: { gain: 0 },
    voice: { gain: -2, sends: { hall: -17 } },
  }),
  returns: settledRooms({
    stage: { process: (audio) => highpass(reverb(audio, { decaySec: 0.55, size: 0.5, preDelayMs: 9, dampHz: 6500, lowCutHz: 260 }), 260, 12) },
    hall: { process: (audio) => highpass(reverb(audio, { decaySec: 1.9, size: 1.3, preDelayMs: 32, dampHz: 5200, lowCutHz: 320 }), 320, 12) },
    stairwell: { process: (audio) => highpass(reverb(audio, { decaySec: 1.15, size: 0.8, preDelayMs: 14, dampHz: 7800, lowCutHz: 380 }), 380, 12) },
    slap: { process: (audio, { grid }) => highpass(lowpass(echo(audio, { sec: grid.sec(3), feedback: 0.34, pingPong: true }), 4200, 12), 450, 12) },
    tape: { process: (audio, { grid }) => echo(audio, { sec: grid.sec(3), feedback: 0.6, pingPong: true, lowHz: 320, highHz: 2600, drive: 2 }) },
    spring: { process: (audio) => spring(audio) },
  }),
  master: {
    lufs: -8.6,
    clipOverDb: 0,
    clipSoftness: 0.15,
    eq: [
      { kind: "highShelf", hz: 5200, db: 0.8 },
      { kind: "bell", hz: 75, db: 1, q: 1 },
    ],
  },
  allowedClashes: [{ parts: ["doubt", "fax"], reason: "地震か踊りかを疑う間だけ、C と C♯ をわざと取り合わせる" }],
});

if (import.meta.main) void produce(import.meta.filename);
