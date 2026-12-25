import {
  at,
  automate,
  byTime,
  clip,
  compress,
  db,
  defineSong,
  duck,
  eq,
  fade,
  highpass,
  hush,
  lengthOf,
  lowpass,
  mixInto,
  needle,
  normalize,
  playAsk,
  produce,
  reverb,
  scale,
  seated,
  slice,
  SR,
  stereo,
  strike,
  strokes,
  sum,
  toMono,
  toStereo,
  vault,
  voiceLine,
  type Grid,
  type Hit,
  type Note,
  type Part,
  type Stereo,
} from "../../../common/src/index.ts";
import { glassBow, hear, ironBow, landslide, nineDays, pulledBack, riser, slosh, wave, written } from "./air.ts";
import {
  bellHit,
  boom,
  drumHit,
  ghosts,
  hatsClosed,
  hatsLoud,
  hullHit,
  iceTicks,
  kick,
  kickHeavy,
  knockHit,
  once,
  pianoStab,
  plates,
  pluckHit,
  rimHit,
  shakers,
  skinHit,
  snare,
  snareHeavy,
  stackLoud,
  stones,
  tubaStab,
} from "./kit.ts";
import {
  ASKED,
  ASK_BREAK,
  ASK_LAST,
  ASK_STILL,
  beatsOf,
  BPM,
  CRASH,
  DAY_STROKES,
  DROPS,
  DRUMS_END,
  fillHits,
  GHOST,
  HAT,
  HEAVY_STRIKES,
  HOLE_END,
  HOLES,
  ICE_TICK,
  isBlast,
  isGrowl,
  KICK,
  KNOCKS,
  LAST_WRITING,
  LIGHT_STRIKES,
  place,
  PLAN,
  RECORD_START,
  SHAKER,
  SNARE,
  SUB,
  SWAY,
  SWAY_NOTES,
  TAIL_SEC,
  TIDE_STRIKES,
  TOGETHER,
  TRACK,
  UNDER,
  WRITING,
  ZENO,
  type Light,
} from "./plan.ts";
import { askHorn, askPiano, farHorn, growl, horn, subNote, sway } from "./voices.ts";

const before = <T extends { step: number }>(events: readonly T[], bar: number): T[] => events.filter((event) => event.step < at(bar));
const after = <T extends { step: number }>(events: readonly T[], bar: number): T[] => events.filter((event) => event.step >= at(bar));

const SECOND = DROPS[1];
const CONVERGED = at(126, 8);
const BIG = byTime(KICK, SNARE);

type Placed = { step: number; audio: Stereo | Float32Array; gainDb?: number; pan?: number; ahead?: boolean };

const onGrid = (grid: Grid, items: readonly Placed[]): Stereo => {
  const out = stereo(grid.length);
  for (const item of items) {
    const start = grid.sample(item.step) - (item.ahead === true ? lengthOf(item.audio) : 0);
    mixInto(out, item.audio, start, { gain: db(item.gainDb ?? 0), pan: item.pan ?? 0 });
  }
  return out;
};

const shut = (grid: Grid, from: number, until: number): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  const first = grid.sample(from);
  const last = grid.sample(until) - 96;
  for (let index = first; index < last + 96; index += 1) {
    out[index] = Math.max(0, 1 - (index - first) / 288, (index - last) / 96);
  }
  return out;
};

const ride = (grid: Grid, points: ReadonlyArray<readonly [step: number, value: number]>): Float32Array =>
  automate({ ...grid, sec: (step) => grid.sample(step) / SR }, points);

const lifted = (grid: Grid, gainDb: number): Float32Array =>
  ride(grid, [[TOGETHER.from, 1], [TOGETHER.from + 0.8, db(gainDb)], [TOGETHER.to - 0.2, db(gainDb)], [TOGETHER.to, 1]]);

const emptied = (audio: Stereo, grid: Grid, bar: number, echo: (audio: Stereo) => Stereo): Stereo => {
  const cut = Math.min(grid.length, Math.max(0, grid.sample(at(bar))));
  const out = stereo(grid.length);
  if (cut > 0) mixInto(out, scale(echo(slice(audio, 0, cut)), ride(grid, [[at(bar - 1, 5), 1], [at(bar - 1, 15), 0]])), 0);
  if (cut < grid.length) mixInto(out, echo(slice(audio, cut)), cut);
  return out;
};

const audible = <T extends { step: number; len: number }>(grid: Grid, notes: readonly T[]): T[] =>
  notes.filter(({ step, len }) => grid.sample(step) < grid.length && grid.sample(step + len) > -SR);

const stillness = (grid: Grid): Float32Array =>
  once("stillness", () =>
    scale(scale(hush(grid, HOLES, { until: HOLE_END }), shut(grid, at(DROPS[0] - 1, 8), at(DROPS[0]))), shut(grid, CONVERGED, at(SECOND))),
  );

const hushed = (audio: Stereo, grid: Grid): Stereo => scale(audio, stillness(grid));

const COUNTING: readonly Light[] = ["bell", "piano", "pluck", "bell", "tuba", "piano", "bell", "drum", "pluck"];
const SIDE: Record<Light, number> = { piano: -0.5, tuba: 0.4, bell: -0.62, pluck: 0.52, drum: 0.2, hull: -0.15 };

const nine = (light: Light, source: () => Stereo): Part => {
  const events = beatsOf(light);
  const counted = ZENO.filter((event) => COUNTING[event.count % COUNTING.length] === light);
  const all: Note[] = byTime(
    events,
    counted.map((event) => ({ step: event.step, len: 1, midi: events[0]!.midi, vel: event.vel, tag: "count" })),
  );
  return {
    stem: light === "hull" ? "hull" : "nine",
    kind: "note",
    events: all,
    render: ({ grid }) =>
      strike(grid, all, source(), {
        velocityDb: 20,
        pan: (event) => SIDE[light] * (Math.floor(event.step / 32) % 2 === 0 ? 1 : -1),
      }),
  };
};

const growls = beatsOf("ooh", "aah", "yei", "low", "moan");
const horns = beatsOf("deep", "wide", "short", "bray");
const impacts: readonly Note[] = HOLES.map((bar) => ({ step: at(bar), len: 1.5, midi: 29, vel: 1, tag: "impact" }));
const counts: readonly Note[] = ZENO.filter((event) => event.stage === 0 || (event.stage === 1 && event.count % 2 === 0)).map((event) => ({
  step: event.step,
  len: 8,
  midi: 29,
  vel: 0.8,
  tag: "count",
}));
const booms = byTime<Note>(beatsOf("boom"), impacts, counts);

const roll: readonly Hit[] = ZENO.filter((event) => event.stage >= 3).map((event) => ({
  step: event.step,
  vel: Math.min(1, 0.3 + (event.step - at(125)) / 40),
  tag: "roll",
}));

const fills = byTime(fillHits("rim"), fillHits("drum"), fillHits("hull"));

const farKicks = UNDER.filter((event) => event.step % 16 !== 8);
const farSnares = UNDER.filter((event) => event.step % 16 === 8);

const dense = (audio: Stereo, ceilingDb: number): Stereo => clip(audio, { ceilingDb, softness: 0.4 });

const highSlosh = (audio: Stereo, grid: Grid, options: { split: number; pan: number; tiltDb: number }): Stereo =>
  sum(toStereo(lowpass(toMono(audio), options.split, 24)), slosh(highpass(audio, options.split, 24), grid, { pan: options.pan, tiltDb: options.tiltDb }));

const QUESTION = { step: at(30, 1.55), name: "did-others-nearby-feel-it", tag: "Did others nearby feel it?" };
const ANSWER = { step: CONVERGED - 0.33, name: "no-others-felt-it", tag: "No others felt it." };
const spoken = [QUESTION, ANSWER];

type Wave = { step: number; bars: number; side: number; which: 1 | 2 | 3; from: number; gainDb: number };
const waves: readonly Wave[] = [
  { step: at(2), bars: 4, side: 1, which: 1, from: 4, gainDb: -4 },
  { step: at(5), bars: 4, side: -1, which: 2, from: 1, gainDb: -5 },
  { step: at(8), bars: 4, side: 1, which: 3, from: 3, gainDb: -5 },
  { step: at(12), bars: 4, side: -1, which: 1, from: 12, gainDb: -5 },
  { step: at(16), bars: 4, side: 1, which: 2, from: 6, gainDb: -7 },
  { step: at(20), bars: 4, side: -1, which: 3, from: 9, gainDb: -7 },
  { step: at(30), bars: 1.5, side: 1, which: 1, from: 9, gainDb: -8 },
  { step: at(96), bars: 6, side: 1, which: 1, from: 6, gainDb: -3 },
  { step: at(101), bars: 6, side: -1, which: 2, from: 2, gainDb: -4 },
  { step: at(106), bars: 6, side: 1, which: 3, from: 5, gainDb: -4 },
  { step: at(111), bars: 6, side: -1, which: 1, from: 18, gainDb: -4 },
  { step: at(182), bars: 6, side: -1, which: 1, from: 8, gainDb: -6 },
  { step: at(186), bars: 2, side: 1, which: 2, from: 4, gainDb: -6 },
];

const SPACE: ReadonlyArray<readonly [bar: number, db: number]> = [
  [0, 0], [30, 0], [32, -5], [47, -5], [47.2, 0], [48, -1], [64, -6],
  ...Array.from({ length: 8 }, (_, index): readonly [number, number] => [65 + index * 2, -6 + 6 * Math.abs(place(65 + index * 2))]),
  [80, -8], [95, -8], [95.2, 0], [96, 2], [127, 2], [128, -2], [143, -2], [143.2, 1], [144, -6], [159, -6], [160, -4], [175, -4], [175.2, 1], [176, 0], [184, 1], [192, 2],
];

const penGain = (vel: number): number => 0.7 * vel;

export default defineSong({
  track: TRACK,
  title: "Nine Days",
  bpm: BPM,
  sections: PLAN,
  tailSec: TAIL_SEC,
  parts: {
    kick: {
      stem: "kick",
      kind: "drum",
      events: KICK,
      render: ({ grid }) =>
        sum(strike(grid, before(KICK, SECOND), kick(), { velocityDb: 16 }), scale(strike(grid, after(KICK, SECOND), kickHeavy(), { velocityDb: 16 }), db(-1.5))),
    },
    snare: {
      stem: "snare",
      kind: "drum",
      events: SNARE,
      render: ({ grid }) =>
        sum(strike(grid, before(SNARE, SECOND), snare(), { velocityDb: 16 }), strike(grid, after(SNARE, SECOND), snareHeavy(), { velocityDb: 16 })),
    },
    ghost: {
      stem: "snare",
      kind: "drum",
      midiKey: 40,
      events: byTime(GHOST, roll),
      render: ({ grid }) => scale(strike(grid, byTime(GHOST, roll), ghosts(), { velocityDb: 22 }), db(-3)),
    },
    fill: {
      stem: "snare",
      kind: "drum",
      midiKey: 45,
      events: fills,
      render: ({ grid }) => {
        const dry = sum(
          scale(strike(grid, fillHits("rim"), rimHit(), { velocityDb: 20, pan: (_, index) => (index % 2 === 0 ? 0.25 : -0.25) }), db(-1)),
          scale(strike(grid, fillHits("drum"), skinHit(), { velocityDb: 20, pan: (_, index) => (index % 2 === 0 ? -0.3 : 0.3) }), db(1)),
          scale(strike(grid, fillHits("hull"), hullHit(), { velocityDb: 20, pan: (_, index) => (index % 2 === 0 ? 0.35 : -0.35) }), db(1)),
        );
        return sum(dry, scale(reverb(dry, { decaySec: 2.4, size: 1.1, preDelayMs: 20, dampHz: 3200, lowCutHz: 180 }), db(-7)));
      },
    },
    hat: {
      stem: "hats",
      kind: "drum",
      events: HAT,
      render: ({ grid }) =>
        sum(
          strike(grid, HAT.filter((event) => event.vel < 0.8), hatsClosed(), { velocityDb: 20 }),
          scale(strike(grid, HAT.filter((event) => event.vel >= 0.8 && event.tag !== "plate"), hatsLoud(), { velocityDb: 20 }), db(-1)),
          scale(strike(grid, HAT.filter((event) => event.tag === "plate"), plates(), { velocityDb: 20 }), db(-7)),
        ),
    },
    shaker: {
      stem: "hats",
      kind: "drum",
      events: SHAKER,
      render: ({ grid }) => scale(strike(grid, SHAKER, shakers(), { velocityDb: 20, offsetMs: 8, pan: (_, index) => (index % 2 === 0 ? 0.3 : -0.3) }), db(-5)),
    },
    tick: {
      stem: "hats",
      kind: "drum",
      midiKey: 75,
      events: ICE_TICK,
      render: ({ grid }) =>
        sum(
          strike(grid, before(ICE_TICK, SECOND), iceTicks(), { velocityDb: 18, pan: (_, index) => Math.sin(index * 2.4) * 0.8 }),
          strike(grid, after(ICE_TICK, SECOND), stones(), { velocityDb: 18, pan: (_, index) => Math.sin(index * 2.4) * 0.8 }),
        ),
    },
    crash: {
      stem: "hats",
      kind: "drum",
      events: CRASH,
      render: ({ grid }) => strike(grid, CRASH, stackLoud(), { velocityDb: 18 }),
    },
    under: {
      stem: "under",
      kind: "fx",
      midiKey: 53,
      events: UNDER,
      render: ({ grid }) => {
        const far = sum(
          strike(grid, before(farKicks, 184), kick(), { velocityDb: 20 }),
          scale(strike(grid, before(farSnares, 184), snare(), { velocityDb: 20 }), db(-2)),
          strike(grid, after(farKicks, 184), kickHeavy(), { velocityDb: 20 }),
          scale(strike(grid, after(farSnares, 184), snareHeavy(), { velocityDb: 20 }), db(-2)),
        );
        const opened = ride(grid, [
          [0, 130], [at(12), 150], [at(24), 300], [at(31), 210], [at(96), 1500], [at(99), 320], [at(106), 170], [at(120), 150], [at(126), 260],
          [at(DRUMS_END), 2200], [at(187), 330], [at(192), 130],
        ]);
        return lowpass(far, opened, 24);
      },
    },
    sub: {
      stem: "sub",
      kind: "note",
      events: SUB,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const note of audible(grid, SUB)) mixInto(out, subNote(grid.sec(note.len), note.settling), grid.sample(note.step), { gain: 0.7 + 0.3 * note.vel });
        return out;
      },
    },
    growl: {
      stem: "growl",
      kind: "note",
      events: growls,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const { step, len, timbre, vel } of audible(grid, growls)) {
          if (isGrowl(timbre)) mixInto(out, growl(timbre, grid.sec(len), Math.floor(step / 32) % 5), grid.sample(step), { gain: db((vel - 1) * 20) });
        }
        return out;
      },
    },
    sway: {
      stem: "sway",
      kind: "note",
      events: SWAY_NOTES,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const { step, len, openings, settling, vel } of audible(grid, SWAY)) {
          mixInto(out, sway(openings, grid.sec(len), grid.stepSec, Math.floor(step / 16) % 4, settling), grid.sample(step), { gain: db((vel - 1) * 20) });
        }
        return out;
      },
    },
    horn: {
      stem: "horn",
      kind: "note",
      events: horns,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const { step, len, timbre, vel } of audible(grid, horns)) {
          if (isBlast(timbre)) mixInto(out, horn(timbre, grid.sec(len), Math.floor(step / 32) % 4), grid.sample(step), { gain: db((vel - 1) * 20) });
        }
        return out;
      },
    },
    piano: nine("piano", pianoStab),
    tuba: nine("tuba", tubaStab),
    bell: nine("bell", bellHit),
    pluck: nine("pluck", pluckHit),
    drum: nine("drum", drumHit),
    hull: nine("hull", hullHit),
    boom: {
      stem: "boom",
      kind: "note",
      events: booms,
      render: ({ grid }) => strike(grid, booms, boom(), { velocityDb: 20 }),
    },
    question: {
      stem: "question",
      kind: "note",
      events: byTime(ASK_BREAK.notes, ASK_STILL.notes, ASK_LAST.notes),
      render: ({ grid }) =>
        sum(
          playAsk(grid, ASK_BREAK.notes, 1.6, askPiano),
          playAsk(grid, ASK_STILL.notes, 0.5, askPiano),
          scale(playAsk(grid, ASK_LAST.notes, 1.8, askHorn), db(-1)),
        ),
    },
    slide: {
      stem: "fall",
      kind: "fx",
      midiKey: 53,
      events: [{ step: 0, vel: 1, tag: "landslide" }, { step: at(SECOND), vel: 1, tag: "landslide" }],
      render: ({ grid }) => onGrid(grid, [{ step: 0, audio: landslide() }, { step: at(SECOND), audio: landslide(), gainDb: -5 }]),
    },
    swellback: {
      stem: "fall",
      kind: "fx",
      midiKey: 53,
      events: [{ step: at(26, 8), vel: 1, tag: "riser" }, { step: at(118), vel: 1, tag: "riser" }],
      render: ({ grid }) => {
        const rise = (bars: number, seed: number): Stereo => riser(bars * grid.barSec, seed);
        const back = (sec: number): Stereo => pulledBack(landslide(), sec);
        return onGrid(grid, [
          { step: at(30), audio: rise(3.5, 3), ahead: true, gainDb: -9 },
          { step: at(30), audio: back(grid.barSec), ahead: true, gainDb: -9 },
          { step: at(64), audio: rise(2, 9), ahead: true, gainDb: -15 },
          { step: CONVERGED, audio: rise(8.5, 12), ahead: true, gainDb: -7 },
          { step: CONVERGED, audio: back(grid.barSec), ahead: true, gainDb: -8 },
          { step: at(160), audio: rise(2, 15), ahead: true, gainDb: -14 },
        ]);
      },
    },
    record: {
      stem: "record",
      kind: "note",
      events: [
        { step: 0, len: at(31), midi: 29, vel: 1, tag: "september, 4008 times faster", free: true },
        { step: RECORD_START, len: CONVERGED - RECORD_START, midi: 53, vel: 1, tag: "september, 16032 times faster", free: true },
        { step: at(SECOND), len: at(32), midi: 29, vel: 0.6, tag: "october, 4008 times faster", free: true },
      ],
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const low = hear("september", "low", 31.5);
        const bars = (CONVERGED - RECORD_START) / 16;
        const high = hear("september", "high", bars);
        const second = hear("october", "low", 32);
        const level = (length: number, points: ReadonlyArray<readonly [number, number]>): Float32Array =>
          automate({ ...grid, length }, points.map(([bar, value]) => [at(bar), db(value)] as const));
        const lengthLow = lengthOf(low.tone);
        const lengthHigh = lengthOf(high.tone);
        const lengthSecond = lengthOf(second.tone);
        mixInto(out, scale(sum(scale(low.tone, db(-2)), scale(low.octave, db(-10))), level(lengthLow, [[0, 0], [16, -3], [24, -8], [30, -12], [31.5, -14]])), grid.sample(0));
        mixInto(out, scale(sum(scale(low.quakes, db(-14)), scale(low.hiss, db(-24))), level(lengthLow, [[0, -8], [2, 0], [24, 0], [30, 2], [31.5, -4]])), grid.sample(0));
        const start = grid.sample(RECORD_START);
        mixInto(out, scale(sum(scale(high.tone, db(-7)), scale(high.octave, db(-14))), level(lengthHigh, [[0, -24], [2.2, -10], [3.2, 0], [18, 0], [33, -3], [bars, -2]])), start);
        mixInto(out, scale(high.quakes, level(lengthHigh, [[0, -30], [3.2, -20], [11, -14], [27, -11], [bars, -7]])), start);
        mixInto(out, scale(high.hiss, level(lengthHigh, [[0, -44], [3.2, -34], [15, -28], [27, -20], [bars, -11]])), start);
        mixInto(out, scale(sum(scale(second.quakes, db(-16)), scale(second.hiss, db(-24))), level(lengthSecond, [[0, 0], [30, 0], [31.9, -40]])), grid.sample(at(SECOND)));
        return out;
      },
    },
    water: {
      stem: "water",
      kind: "fx",
      midiKey: 53,
      events: waves.map(({ step }) => ({ step, vel: 0.6, tag: "wave" })),
      render: ({ grid }) =>
        onGrid(grid, waves.map((item) => ({ step: item.step, audio: wave(item.which, item.from, item.bars * grid.barSec, item.side), gainDb: item.gainDb }))),
    },
    iron: {
      stem: "water",
      kind: "note",
      events: [
        { step: at(6), len: 32, midi: 77, vel: 0.5 },
        { step: at(14), len: 32, midi: 77, vel: 0.5 },
        { step: at(98), len: 40, midi: 77, vel: 0.6 },
        { step: at(114), len: 40, midi: 77, vel: 0.6 },
        { step: at(185), len: 40, midi: 65, vel: 0.5 },
      ],
      render: ({ grid }) =>
        onGrid(grid, [
          { step: at(6), audio: ironBow(3.4), gainDb: -18, pan: 0.5 },
          { step: at(14), audio: ironBow(3.4), gainDb: -18, pan: -0.5 },
          { step: at(98), audio: ironBow(5), gainDb: -15, pan: -0.5 },
          { step: at(114), audio: ironBow(5), gainDb: -14, pan: 0.6 },
          { step: at(185), audio: glassBow(14, 4.2), gainDb: -16, pan: 0.4 },
        ]),
    },
    ship: {
      stem: "ship",
      kind: "note",
      events: [{ step: at(104), len: 26, midi: 41, vel: 0.9, tag: "ship" }],
      render: ({ grid }) => onGrid(grid, [{ step: at(104), audio: farHorn(grid.sec(26)), gainDb: -5, pan: 0.25 }]),
    },
    voice: {
      stem: "voice",
      kind: "voice",
      midiKey: 53,
      events: spoken.map(({ step, tag }) => ({ step, vel: 1, tag, free: true })),
      render: ({ grid }) => onGrid(grid, spoken.map(({ step, name }) => ({ step, audio: normalize(voiceLine(name), -3) }))),
    },
    knock: {
      stem: "hand",
      kind: "drum",
      midiKey: 77,
      events: KNOCKS,
      render: ({ grid }) => scale(strike(grid, KNOCKS, knockHit(), { velocityDb: 0 }), db(-1)),
    },
    needle: {
      stem: "hand",
      kind: "fx",
      midiKey: 53,
      events: byTime<Hit>(
        [...WRITING, LAST_WRITING].map(({ step, vel }) => ({ step, vel, tag: "needle", free: true })),
        [ASK_BREAK, ASK_STILL, ASK_LAST].map(({ stroke }) => stroke),
      ),
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const pen = (path: Float32Array, seed: string): Stereo => seated(fade(needle(path, path.length, { seed, exponent: 1, floor: 0.015 }), 0.012, 0.03));
        WRITING.forEach(({ step, until, vel }, index) => {
          const length = grid.sample(until) - grid.sample(step);
          const second = step >= at(SECOND);
          const hours = second ? 0.7 + (step - at(SECOND)) / 120 : 1 + Math.max(0, step - at(32)) / 100;
          mixInto(out, pen(written(second ? "october" : "september", hours, length), "pen/" + String(index)), grid.sample(step), { gain: penGain(vel) });
        });
        const last = nineDays(grid.sample(LAST_WRITING.until) - grid.sample(LAST_WRITING.step));
        mixInto(out, pen(last, "pen/last"), grid.sample(LAST_WRITING.step), { gain: penGain(LAST_WRITING.vel) });
        const single = strokes({ from: 0.55, to: 0.85 });
        [ASK_BREAK, ASK_STILL, ASK_LAST].forEach(({ stroke }, index) => mixInto(out, seated(single[index * 9]!), grid.sample(stroke.step), { gain: 0.42 }));
        return out;
      },
    },
    tally: {
      stem: "hand",
      kind: "fx",
      midiKey: 53,
      events: DAY_STROKES,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const single = strokes({ from: 0.25, to: 0.5 });
        DAY_STROKES.forEach(({ step }, index) => mixInto(out, seated(single[index * 3]!), grid.sample(step), { gain: 0.34 }));
        return out;
      },
    },
  },
  stems: {
    kick: { gain: -2.5, insert: (audio, { grid }) => hushed(eq(audio, [{ kind: "bell", hz: 190, db: -3.5, q: 0.9 }]), grid) },
    snare: { gain: -4.5, insert: (audio, { grid }) => hushed(eq(audio, [{ kind: "highShelf", hz: 6500, db: -2.5 }]), grid), sends: { room: -17 } },
    hats: {
      gain: -5,
      insert: (audio, { grid }) => hushed(slosh(audio, grid, { pan: 0.5, tiltDb: 3.5 }), grid),
      sends: { room: -19 },
    },
    under: { gain: -7, insert: (audio, { grid }) => hushed(audio, grid), sends: { fjord: -9 } },
    sub: { gain: -11.5, insert: (audio, { grid }) => hushed(scale(scale(audio, duck(grid, KICK, { depthDb: 14, holdMs: 30, releaseMs: 70 })), duck(grid, SNARE, { depthDb: 9, holdMs: 45, releaseMs: 110 })), grid) },
    growl: {
      gain: -8,
      insert: (audio, { grid }) =>
        hushed(
          scale(
            highSlosh(dense(eq(audio, [{ kind: "bell", hz: 190, db: -7, q: 0.7 }, { kind: "highShelf", hz: 5000, db: 5 }]), -5), grid, { split: 220, pan: 0.15, tiltDb: 5.5 }),
            scale(duck(grid, BIG, { depthDb: 8, holdMs: 25, releaseMs: 65 }), lifted(grid, 1.5)),
          ),
          grid,
        ),
      sends: { fjord: -24 },
    },
    sway: {
      gain: -7,
      insert: (audio, { grid }) =>
        hushed(
          scale(
            highSlosh(dense(eq(audio, [{ kind: "bell", hz: 170, db: -9, q: 0.8 }, { kind: "bell", hz: 460, db: 3.5, q: 0.7 }, { kind: "bell", hz: 950, db: 2, q: 0.7 }, { kind: "highShelf", hz: 1100, db: 6 }]), -4), grid, { split: 220, pan: 0.15, tiltDb: 5.5 }),
            scale(
              scale(duck(grid, BIG, { depthDb: 8, holdMs: 25, releaseMs: 65 }), duck(grid, TIDE_STRIKES, { depthDb: 6, holdMs: 50, releaseMs: 70, early: 10 })),
              scale(
                duck(grid, HEAVY_STRIKES, { depthDb: 12, attackMs: 12, holdMs: 90, releaseMs: 70, early: 40 }),
                duck(grid, LIGHT_STRIKES, { depthDb: 15, attackMs: 12, holdMs: 200, releaseMs: 90, early: 40 }),
              ),
            ),
          ),
          grid,
        ),
      sends: { fjord: -20 },
    },
    horn: {
      gain: -8.5,
      insert: (audio, { grid }) =>
        hushed(
          scale(
            highSlosh(dense(eq(audio, [{ kind: "bell", hz: 180, db: -8.5, q: 0.7 }, { kind: "bell", hz: 1400, db: 2, q: 0.6 }, { kind: "highShelf", hz: 1800, db: 8 }]), -5), grid, { split: 200, pan: 0.15, tiltDb: 5.5 }),
            scale(duck(grid, BIG, { depthDb: 8, holdMs: 25, releaseMs: 65 }), lifted(grid, 1.5)),
          ),
          grid,
        ),
      sends: { fjord: -20 },
    },
    nine: {
      gain: -5.5,
      insert: (audio, { grid }) =>
        hushed(
          scale(
            slosh(
              dense(eq(compress(audio, { thresholdDb: -18, ratio: 2.5, attackMs: 8, releaseMs: 90, makeupDb: 2 }), [{ kind: "bell", hz: 180, db: -3, q: 0.9 }]), -6),
              grid,
              { pan: 0.4, tiltDb: 4.5 },
            ),
            scale(duck(grid, SNARE, { depthDb: 4, releaseMs: 60 }), lifted(grid, 1)),
          ),
          grid,
        ),
      sends: { fjord: -13 },
    },
    hull: {
      gain: -3.5,
      insert: (audio, { grid }) => hushed(scale(slosh(dense(audio, -6), grid, { pan: 0.4, tiltDb: 3.5 }), scale(duck(grid, SNARE, { depthDb: 4, releaseMs: 60 }), lifted(grid, 1))), grid),
      sends: { fjord: -10 },
    },
    boom: { gain: -10, insert: (audio, { grid }) => hushed(scale(audio, duck(grid, KICK, { depthDb: 8, releaseMs: 60 })), grid), sends: { fjord: -14 } },
    question: { gain: -9, sends: { fjord: -8 } },
    fall: { gain: -7, insert: (audio, { grid }) => hushed(scale(audio, duck(grid, BIG, { depthDb: 6, releaseMs: 120 })), grid) },
    record: { gain: -8, insert: (audio, { grid }) => hushed(scale(audio, duck(grid, BIG, { depthDb: 6, releaseMs: 160 })), grid) },
    water: { gain: -14, insert: (audio, { grid }) => hushed(scale(audio, duck(grid, BIG, { depthDb: 6, releaseMs: 160 })), grid), sends: { fjord: -16 } },
    ship: { gain: -10, sends: { fjord: -8 } },
    voice: { gain: -4, sends: { room: -14 } },
    hand: { gain: -4 },
  },
  returns: {
    fjord: {
      process: (audio, { grid }) =>
        scale(
          scale(
            scale(
              eq(
                emptied(audio, grid, ASKED, (part) => reverb(part, { decaySec: 5.2, size: 1.5, preDelayMs: 42, dampHz: 4200, lowCutHz: 280 })),
                [{ kind: "bell", hz: 420, db: -3, q: 0.8 }],
              ),
              duck(grid, BIG, { depthDb: 5, releaseMs: 180 }),
            ),
            ride(grid, SPACE.map(([bar, value]) => [at(bar), db(value)] as const)),
          ),
          scale(scale(hush(grid, HOLES, { until: HOLE_END, floorDb: -16 }), shut(grid, at(DROPS[0] - 1, 8), at(DROPS[0]))), shut(grid, CONVERGED, at(SECOND))),
        ),
    },
    room: {
      process: (audio) =>
        eq(vault(audio), [{ kind: "bell", hz: 310, db: -5, q: 2.2 }, { kind: "bell", hz: 349, db: 3, q: 4 }, { kind: "bell", hz: 742, db: -3.5, q: 3 }, { kind: "bell", hz: 698, db: 3, q: 4 }]),
    },
  },
  master: { lufs: -9.2, eq: [{ kind: "bell", hz: 230, db: -1.8, q: 0.6 }], glueDb: 1.2, clipSoftness: 0.4, clipOverDb: 1.4 },
});



if (import.meta.main) void produce(import.meta.filename);
