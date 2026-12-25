import {
  clip,
  compress,
  db,
  drive,
  duck,
  eq,
  highpass,
  hz,
  ladder,
  lowpass,
  oscillate,
  phaser,
  SAW,
  scale,
  settle,
  sine,
  SR,
  stereo,
  sum,
  tableFrom,
  toStereo,
  width,
  type Grid,
  type Note,
  type Stereo,
  type Wavetable,
} from "../../../common/src/index.ts";
import { fft } from "../../../common/src/fft.ts";
import { kicks, snares } from "./drums.ts";
import { ride } from "./motion.ts";
import { bassNotes, growlNotes, type Low, type Way } from "./music.ts";
import { PASSES, type Pass } from "./plan.ts";
import { ERUPTION_BAR, KM_PER_BAR, passKm, recordSecAt, window } from "./pressure.ts";

const SIZE = 2048;

export const cycleOf = (pass: number, fromSec: number, lengthSec: number, tilt: number): Float64Array => {
  const cut = window(recordSecAt(ERUPTION_BAR + passKm(pass) / KM_PER_BAR) + fromSec, lengthSec);
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < SIZE; index += 1) real[index] = cut[Math.floor((index * cut.length) / SIZE)]!;
  fft(real, imaginary);
  real[0] = 0;
  imaginary[0] = 0;
  for (let harmonic = 1; harmonic <= SIZE / 2; harmonic += 1) {
    const gain = harmonic > 220 ? 0 : harmonic ** tilt;
    real[harmonic]! *= gain;
    imaginary[harmonic]! *= gain;
    if (harmonic < SIZE / 2) {
      real[SIZE - harmonic]! *= gain;
      imaginary[SIZE - harmonic]! *= gain;
    }
  }
  fft(real, imaginary, true);
  const peak = real.reduce((high, value) => Math.max(high, Math.abs(value)), 1e-9);
  return real.map((value) => value / peak);
};

const passAt = (step: number): Pass => PASSES.findLast((pass) => step >= pass.bar * 16) ?? PASSES[0]!;
const moving = (...ways: readonly Way[]): Low[] => bassNotes.filter((note) => ways.includes(note.way));
const SWING = 1.5;
const swung = settle(Math.round(2.6 * SR), { depth: 1, delaySec: 0.012 });
const swingOf = (note: Note, passed: number): number => (note.tag === "settle" ? (swung[passed] ?? 0) : 0);

const tables = new Map<number, Wavetable>();
const tableOf = (pass: number): Wavetable => {
  const known = tables.get(pass);
  if (known !== undefined) return known;
  const made = tableFrom(cycleOf(pass, -1500, 5400, 0.45), cycleOf(pass, -600, 2700, 0.75), cycleOf(pass, -300, 1500, 0.95));
  tables.set(pass, made);
  return made;
};

type Shaped = { level: Float32Array; pitch: Float32Array };

const glided = (grid: Grid, notes: readonly Note[], options: { attackMs: number; releaseMs: number; decay: number; drop: number; glideMs: number }): Shaped => {
  const level = new Float32Array(grid.length);
  const pitch = new Float32Array(grid.length).fill(40);
  let before: Note | undefined;
  for (const note of notes) {
    const start = grid.sample(note.step);
    const end = grid.sample(note.step + note.len);
    const release = Math.round((options.releaseMs / 1000) * SR);
    const attack = Math.round((options.attackMs / 1000) * SR);
    const near = before !== undefined && note.step - (before.step + before.len) < 1.01;
    const slide = near && before !== undefined ? before.midi - note.midi : 0;
    for (let index = Math.max(0, start); index < Math.min(grid.length, end + release); index += 1) {
      const passed = index - start;
      const sec = passed / SR;
      const rise = passed < attack ? Math.sin((passed / attack) * (Math.PI / 2)) ** 2 : 1;
      const fall = index < end ? 1 : Math.cos(((index - end) / release) * (Math.PI / 2)) ** 2;
      const held = options.decay + (1 - options.decay) * Math.exp(-sec / 0.35);
      const value = rise * fall * held * note.vel;
      if (value >= level[index]! || index < end) level[index] = value;
      const gliding = slide * Math.exp(-sec / (options.glideMs / 1000));
      pitch[index] = hz(note.midi + gliding + options.drop * Math.exp(-sec / 0.018) + SWING * swingOf(note, passed));
    }
    for (let index = Math.max(0, end + release); index < grid.length; index += 1) {
      if (index > end + release + SR) break;
      pitch[index] = hz(note.midi);
    }
    before = note;
  }
  return { level, pitch };
};

const swelling = (grid: Grid, notes: readonly Note[], power: number): Shaped => {
  const level = new Float32Array(grid.length);
  const pitch = new Float32Array(grid.length).fill(40);
  const release = Math.round(0.006 * SR);
  for (const note of notes) {
    const start = grid.sample(note.step);
    const end = grid.sample(note.step + note.len);
    for (let index = Math.max(0, start); index < Math.min(grid.length, end + release); index += 1) {
      const amount = Math.min(1, (index - start) / (end - start));
      const fall = index < end ? 1 : 1 - (index - end) / release;
      level[index] = amount ** power * fall * note.vel;
      pitch[index] = hz(note.midi + 4 * Math.exp(-(end - index) / SR / 0.03) * (index < end ? 1 : 0));
    }
  }
  return { level, pitch };
};

const times = (audio: Float32Array, gain: Float32Array): Float32Array => {
  const out = new Float32Array(audio.length);
  for (let index = 0; index < out.length; index += 1) out[index] = audio[index]! * gain[index]!;
  return out;
};

const SEVENTH = PASSES[6]!.bar * 16;
const SEVENTH_PHASE = { sub: 0.7123880238, core: 0.8222229426 };
const restarted = (grid: Grid, pitch: Float32Array, phase: number, voice: (pitch: Float32Array, phase: number) => Float32Array): Float32Array => {
  const turn = Math.max(0, Math.min(grid.length, grid.sample(SEVENTH)));
  const out = new Float32Array(grid.length);
  out.set(voice(pitch.subarray(0, turn), 0));
  out.set(voice(pitch.subarray(turn), phase), turn);
  return out;
};

const pushed = (grid: Grid, kickDb: number, snareDb: number): Float32Array => {
  const kick = duck(grid, kicks, { depthDb: kickDb, attackMs: 1.5, holdMs: 34, releaseMs: 85 });
  const snare = duck(grid, snares, { depthDb: snareDb, attackMs: 1.5, holdMs: 30, releaseMs: 90 });
  for (let index = 0; index < kick.length; index += 1) kick[index]! *= snare[index]!;
  return kick;
};

export const renderSub = (grid: Grid): Stereo => {
  const long = glided(grid, moving("long"), { attackMs: 5, releaseMs: 34, decay: 0.72, drop: 5, glideMs: 40 });
  const tight = glided(grid, moving("riff", "roll"), { attackMs: 4, releaseMs: 22, decay: 0.9, drop: 2.5, glideMs: 26 });
  const soft = glided(grid, moving("soft"), { attackMs: 60, releaseMs: 220, decay: 0.95, drop: 0, glideMs: 60 });
  const back = swelling(grid, moving("back"), 1.7);
  const voice = ({ level, pitch }: Shaped, heatDb: number, tone = sine(pitch, grid.length)): Float32Array =>
    drive(times(tone, level), { shape: "tube", gainDb: heatDb, trimDb: -heatDb * 0.55, bias: 0.06 });
  const running = restarted(grid, tight.pitch, SEVENTH_PHASE.sub, (part, phase) => sine(part, part.length, { phase }));
  const mixed = sum(voice(long, 6), voice(tight, 4, running), voice(soft, 2), voice(back, 6));
  const evened = eq(lowpass(highpass(mixed, 28, 12), 210, 24), [
    { kind: "lowShelf", hz: 62, db: 2 },
    { kind: "bell", hz: 84, db: -2.5, q: 1.1 },
  ]);
  const held = scale(evened, pushed(grid, 7, 2.5));
  return scale(clip(held, { ceilingDb: -1, softness: 0.4 }), db(-1));
};

const WOBBLE = [0, 2, 0, 3, 0, 1, 4, 0] as const;

const cutoffFor = (grid: Grid, notes: readonly Note[], base: (note: Note) => number, reach: (note: Note) => number, talking: (note: Note) => boolean): Float32Array => {
  const out = new Float32Array(grid.length).fill(220);
  notes.forEach((note, order) => {
    const start = grid.sample(note.step);
    const end = grid.sample(note.step + note.len) + Math.round(0.03 * SR);
    const low = base(note);
    const high = low * reach(note);
    const turns = talking(note) && note.tag !== "settle" ? WOBBLE[order % WOBBLE.length]! : 0;
    for (let index = Math.max(0, start); index < Math.min(grid.length, end); index += 1) {
      const amount = (index - start) / Math.max(1, end - start);
      const plucked = Math.exp(-((index - start) / SR) / 0.11);
      const talked = turns === 0 ? plucked : 0.5 - 0.5 * Math.cos(2 * Math.PI * turns * amount);
      const rested = note.tag === "settle" ? 0.45 * Math.exp(-((index - start) / SR) / 0.5) + 0.75 * swingOf(note, index - start) : 0;
      out[index] = low * (high / low) ** Math.max(0, Math.max(plucked * 0.75, talked) + rested);
    }
  });
  return out;
};

const DETUNE = [-0.13, -0.06, 0, 0.07, 0.14] as const;
const SUNG_FROM = 4;
const looseness = (pass: number): number => (pass < SUNG_FROM ? 1 : 0.4);

const thick = (grid: Grid, shape: Shaped, notes: readonly Note[], position: Float32Array): Stereo => {
  const out = stereo(grid.length);
  const ranges = PASSES.map((pass) => ({
    index: pass.index,
    from: Math.max(0, grid.sample(pass.bar * 16)),
    to: Math.min(grid.length, grid.sample((pass.bar + pass.bars) * 16)),
  })).filter((range) => range.to > range.from && notes.some((note) => passAt(note.step).index === range.index));
  for (const range of ranges) {
    const size = range.to - range.from;
    const level = shape.level.subarray(range.from, range.to);
    const pitch = shape.pitch.subarray(range.from, range.to);
    const place = position.subarray(range.from, range.to);
    DETUNE.forEach((semitones, voice) => {
      const ratio = 2 ** ((semitones * looseness(range.index)) / 12);
      const audio = oscillate(tableOf(range.index), pitch.map((value) => value * ratio), size, { phase: (voice * 0.37) % 1, position: place });
      const side = voice === 2 ? 0 : (voice % 2 === 0 ? 1 : -1) * 0.75;
      const left = Math.cos(((side + 1) * Math.PI) / 4) * 0.62;
      const right = Math.sin(((side + 1) * Math.PI) / 4) * 0.62;
      for (let index = 0; index < size; index += 1) {
        const value = audio[index]! * level[index]!;
        out.left[range.from + index]! += value * left;
        out.right[range.from + index]! += value * right;
      }
    });
  }
  return out;
};

const baseOf = (note: Low, second: number): number =>
  note.way === "long" ? 300 : note.way === "roll" ? 380 : note.step < second ? 520 : 430;
const reachOf = (note: Low, second: number): number =>
  note.way === "long" ? 2.4 : note.way === "roll" ? 2.8 : note.step < second ? 4.2 : 8;

export const renderReese = (grid: Grid): Stereo => {
  const forward = growlNotes.filter((note) => note.way !== "back");
  const back = growlNotes.filter((note) => note.way === "back");
  const second = PASSES[SUNG_FROM]!.bar * 16;
  const position = ride(grid, PASSES.flatMap((pass): Array<[number, number]> => [
    [pass.bar * 16, 0.15],
    [(pass.bar + pass.bars * 0.5) * 16, 0.85],
    [(pass.bar + pass.bars) * 16 - 0.01, 0.3],
  ]));

  const shape = glided(grid, forward, { attackMs: 3, releaseMs: 18, decay: 0.86, drop: 0, glideMs: 24 });
  const opened = ladder(
    drive(thick(grid, shape, forward, position), { shape: "tanh", gainDb: 10, trimDb: -4 }),
    cutoffFor(
      grid,
      forward,
      (note) => baseOf(note as Low, second),
      (note) => reachOf(note as Low, second),
      (note) => (note as Low).way === "riff" && note.step >= second,
    ),
    { resonance: 0.26, drive: 1.5 },
  );
  const moved = phaser(opened, { center: ride(grid, PASSES.flatMap((pass): Array<[number, number]> => [
    [pass.bar * 16, 420],
    [(pass.bar + 4) * 16, 1500],
    [(pass.bar + 8) * 16, 500],
    [(pass.bar + 12) * 16, 1900],
    [(pass.bar + 16) * 16 - 0.01, 460],
  ]), "log"), stages: 4, feedback: 0.35, mix: 0.4 });
  const near = ride(grid, [
    [second - 1, 0],
    [second, 1],
    [PASSES[6]!.bar * 16 + 256, 1],
    [PASSES[6]!.bar * 16 + 264, 0],
  ]);
  const apart = near.map((value) => 1 - value);
  const still = sum(scale(moved, near.map((value) => 1 - value * 0.7)), scale(opened, near.map((value) => value * 0.7)));
  const core = lowpass(
    drive(times(restarted(grid, shape.pitch.map((value) => value * 2), SEVENTH_PHASE.core, (part, phase) => oscillate(SAW, part, part.length, { phase })), times(shape.level, near)), { shape: "soft", gainDb: 6, trimDb: -4 }),
    1150,
    24,
  );

  const backShape = swelling(grid, back, 1.25);
  const pulled = new Float32Array(grid.length);
  for (let index = 0; index < pulled.length; index += 1) pulled[index] = 160 * 16 ** (backShape.level[index]! ** 1.4);
  const sucked = ladder(drive(thick(grid, backShape, back, position), { shape: "tanh", gainDb: 9, trimDb: -4 }), pulled, { resonance: 0.3, drive: 1.3 });

  const pressed = compress(sum(still, sucked, toStereo(scale(core, db(-7)))), { thresholdDb: -20, ratio: 3, attackMs: 6, releaseMs: 80, makeupDb: 6 });
  const shaped = eq(drive(pressed, { shape: "soft", gainDb: 5, trimDb: -3 }), [
    { kind: "lowCut", hz: 92, slope: 24 },
    { kind: "bell", hz: 240, db: -2.5, q: 0.9 },
    { kind: "bell", hz: 1000, db: 3, q: 0.8 },
    { kind: "bell", hz: 2400, db: 2, q: 0.9 },
    { kind: "highCut", hz: 8000, slope: 12 },
  ]);
  const sung = eq(shaped, [{ kind: "bell", hz: 480, db: 3.8, q: 0.7 }]);
  return scale(width(sum(scale(shaped, apart), scale(sung, near)), 0.85), pushed(grid, 4, 4.5));
};
