import {
  at,
  automate,
  clamp,
  db,
  drive,
  eq,
  highpass,
  ladder,
  lowpass,
  mixInto,
  phaser,
  playAsk,
  random,
  scale,
  settled,
  sine,
  SR,
  stereo,
  sum,
  type Grid,
  type Note,
  type Signal,
  type Stereo,
} from "../../../common/src/index.ts";
import { blow, longClarinet, zeroOf } from "./reed.ts";
import type { Throb } from "./lines.ts";
import { barSample, BEAT, HIGH_REED, LOW_REED, tuned } from "./theory.ts";

export const BEAT_HZ = 1 / BEAT;

const longTone = (level: 1 | 2 | 3, frequency: Signal, length: number): Stereo => {
  const reed = longClarinet(50, level);
  return blow(reed, { frequency, length, start: zeroOf(reed) });
};

const segment = (from: number, to: number, tailSec = 0): { start: number; length: number } => {
  const start = barSample(from);
  return { start, length: barSample(to) - start + Math.round(tailSec * SR) };
};

const glideUp = (length: number, waitSamples: number, reachSamples: number, low: number, high: number): Float32Array => {
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const amount = clamp((index - waitSamples) / Math.max(1, reachSamples - waitSamples), 0, 1);
    out[index] = low + (high - low) * amount;
  }
  return out;
};

const place = (target: Stereo, audio: Stereo, start: number, gain: number | Float32Array): void => {
  mixInto(target, scale(audio, gain), start);
};

const tapered = (length: number, points: ReadonlyArray<readonly [sec: number, dbValue: number]>, inSec: number, outSec: number): Float32Array => {
  const out = new Float32Array(length);
  let cursor = 0;
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    while (cursor < points.length - 2 && sec > points[cursor + 1]![0]) cursor += 1;
    const [fromSec, fromDb] = points[cursor]!;
    const [toSec, toDb] = points[Math.min(points.length - 1, cursor + 1)]!;
    const amount = clamp((sec - fromSec) / Math.max(1e-6, toSec - fromSec), 0, 1);
    const rise = clamp(sec / inSec, 0, 1);
    const fall = clamp((length - index) / SR / outSec, 0, 1);
    out[index] = db(fromDb + (toDb - fromDb) * amount) * Math.sin((rise * Math.PI) / 2) ** 2 * Math.sin((fall * Math.PI) / 2) ** 2;
  }
  return out;
};

const barsToSec = (bars: number): number => bars * BEAT * 4;

const scaled = (signal: Signal, ratio: number): Signal => (typeof signal === "number" ? signal * ratio : signal.map((value) => value * ratio));

const steady = (note: Note, frequency: number, length: number, depth: number): Signal =>
  note.tag === "settle" ? settled(frequency, length, { depth }) : frequency;

type Layer = { ratio: number; level: 1 | 2 | 3; pan: number; gain: number };

export const openingDrone = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const { start, length } = segment(1, 56, 1.5);
  const layers: Array<Layer & { enter: number; from: number }> = [
    { ratio: 1, level: 1, pan: -0.32, gain: -4.5, enter: 0, from: 1.2 },
    { ratio: 1, level: 2, pan: 0.34, gain: -7.5, enter: 5, from: 4 },
    { ratio: 0.5, level: 2, pan: 0, gain: -5.5, enter: 2, from: 3 },
    { ratio: 0.25, level: 3, pan: 0, gain: -7, enter: 6, from: 4 },
  ];
  const colour = automate(grid, [[at(0), 700], [at(8), 1100], [at(19), 2600], [at(24), 2000], [at(40), 1300], [at(56), 900]]);
  for (const layer of layers) {
    const low = LOW_REED * layer.ratio;
    const high = HIGH_REED * layer.ratio;
    const still = longTone(layer.level, low, length);
    const rising = longTone(layer.level, glideUp(length, barSample(3) - start, barSample(19) - start, low, high), length);
    const shaped = lowpass(sum(still, rising), colour.subarray(start, start + length), 12);
    const envelope = tapered(
      length,
      [
        [0, -20],
        [barsToSec(layer.enter), -16],
        [barsToSec(Math.max(layer.enter + 2, 7)), -5],
        [barsToSec(17.6), 0],
        [barsToSec(21), -3],
        [barsToSec(23), -5],
        [barsToSec(39), -8],
        [barsToSec(49), -15],
        [barsToSec(55), -26],
      ],
      layer.from,
      1.5,
    );
    mixInto(out, scale(shaped, envelope), start, { gain: db(layer.gain), pan: layer.pan });
  }
  return out;
};

export const STILL_AT = 247;

export const closingDrone = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const { start, length } = segment(224, 249.6, 0.2);
  const layers: Layer[] = [
    { ratio: 1, level: 1, pan: -0.3, gain: -4.5 },
    { ratio: 1, level: 2, pan: 0.3, gain: -8 },
    { ratio: 0.5, level: 2, pan: 0, gain: -6 },
    { ratio: 0.25, level: 2, pan: 0, gain: -9 },
  ];
  for (const layer of layers) {
    const low = LOW_REED * layer.ratio;
    const high = HIGH_REED * layer.ratio;
    const lower = longTone(layer.level, low, length);
    const upper = longTone(layer.level, glideUp(length, barSample(STILL_AT - 16) - start, barSample(STILL_AT) - start, high, low), length);
    const shaped = lowpass(sum(lower, upper), 1700, 12);
    const envelope = tapered(
      length,
      [
        [0, -30],
        [barsToSec(8), -12],
        [barsToSec(16), -5],
        [barsToSec(22), -3],
        [barsToSec(23.6), -9],
        [barsToSec(25), -30],
        [barsToSec(25.6), -46],
      ],
      1.5,
      0.8,
    );
    mixInto(out, scale(shaped, envelope), start, { gain: db(layer.gain), pan: layer.pan });
  }
  return out;
};

export const middleDrone = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const spans = [
    { from: 112, to: 128, points: [[0, -34], [barsToSec(8), -14], [barsToSec(14), -6], [barsToSec(16), -10]] },
    { from: 131, to: 151, points: [[0, -40], [barsToSec(2), -9], [barsToSec(12), -12], [barsToSec(17), -10], [barsToSec(20), -8]] },
  ] as const;
  const layers: Layer[] = [
    { ratio: 1, level: 1, pan: -0.35, gain: -6 },
    { ratio: 1, level: 2, pan: 0.35, gain: -9 },
    { ratio: 0.5, level: 1, pan: 0, gain: -7 },
  ];
  for (const span of spans) {
    const { start, length } = segment(span.from, span.to, 0.4);
    for (const layer of layers) {
      const pair = sum(longTone(layer.level, LOW_REED * layer.ratio, length), longTone(layer.level, HIGH_REED * layer.ratio, length));
      mixInto(out, scale(lowpass(pair, 1500, 12), tapered(length, span.points, 1.2, 0.5)), start, { gain: db(layer.gain), pan: layer.pan });
    }
  }
  return out;
};

export type Jump = { bar: number; bars: number; octave: number };

export const octaveRiser = (grid: Grid, jumps: readonly Jump[], options: { drive: number; from: number; to: number }): Stereo => {
  const out = stereo(grid.length);
  const first = jumps[0]!;
  const last = jumps.at(-1)!;
  const total = last.bar + last.bars - first.bar;
  for (const jump of jumps) {
    const { start, length } = segment(jump.bar, jump.bar + jump.bars, 0.05);
    const ratio = 2 ** jump.octave;
    const parts = [
      { level: 3 as const, pan: -0.45, detune: 1.0009 },
      { level: 3 as const, pan: 0, detune: 1 },
      { level: 2 as const, pan: 0.45, detune: 0.9991 },
    ].map((voice) => {
      const pair = sum(longTone(voice.level, LOW_REED * ratio * voice.detune, length), longTone(voice.level, HIGH_REED * ratio * voice.detune, length));
      const placed = stereo(length);
      mixInto(placed, pair, 0, { pan: voice.pan });
      return placed;
    });
    const mix = sum(...parts);
    const gain = new Float32Array(length);
    const cutoff = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const along = clamp((jump.bar - first.bar + index / SR / barsToSec(1)) / total, 0, 1);
      gain[index] =
        db(options.from + (options.to - options.from) * along) * Math.min(1, index / (0.004 * SR)) * Math.min(1, (length - index) / (0.02 * SR));
      cutoff[index] = 380 * (9000 / 380) ** (along ** 1.25);
    }
    const driven = drive(scale(mix, 2.2), { shape: "tube", gainDb: options.drive, trimDb: -options.drive * 0.45 });
    place(out, ladder(driven, cutoff, { resonance: 0.18 }), start, gain);
  }
  return out;
};

const barsLeft = (sec: number, edge: number): number => clamp(sec / edge, 0, 1);

export const SETTLE_DEPTH = 1.1;

export const subBass = (grid: Grid, notes: readonly Note[]): Stereo => {
  const mono = new Float32Array(grid.length);
  const upper = new Float32Array(grid.length);
  for (const note of notes) {
    const start = grid.sample(note.step);
    const length = grid.sample(note.step + note.len) - start;
    const frequency = steady(note, tuned(note.midi), length, SETTLE_DEPTH);
    const body = sine(frequency, length);
    const second = sine(scaled(frequency, 2), length, { phase: 0.12 });
    const third = sine(scaled(frequency, 3), length, { phase: 0.02 });
    const level = db((Math.min(1, note.vel / 0.8) - 1) * 12);
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      const shape = Math.sin((barsLeft(sec, 0.007) * Math.PI) / 2) * Math.sin((barsLeft((length - index) / SR, 0.03) * Math.PI) / 2);
      const easing = 1 - 0.18 * (1 - Math.exp(-sec / 0.25));
      const place = start + index;
      if (place >= mono.length) break;
      mono[place]! += body[index]! * shape * easing * level;
      upper[place]! += (second[index]! * 0.3 + third[index]! * 0.16) * shape * easing * level;
    }
  }
  const warmed = drive(mono, { shape: "soft", gainDb: 3.2, trimDb: -2.6 });
  const out = stereo(grid.length);
  for (let index = 0; index < out.left.length; index += 1) {
    const value = warmed[index]! * 0.62 + upper[index]! * 0.55;
    out.left[index] = value;
    out.right[index] = value;
  }
  return out;
};

export const pairOf = (midi: number, wobble: number): readonly [number, number] => {
  const gap = wobble * BEAT_HZ;
  const pitchClass = midi % 12;
  if (pitchClass === 2 || pitchClass === 3) {
    const ratio = 2 ** Math.round((midi - 50.5) / 12);
    if (Math.abs((HIGH_REED - LOW_REED) * ratio - gap) < 0.01) return [LOW_REED * ratio, HIGH_REED * ratio];
  }
  return [tuned(midi) - gap / 2, tuned(midi) + gap / 2];
};

const pairTone = (pair: readonly [number, number], move: Signal, length: number, detune: number, level: 1 | 2 | 3): Stereo =>
  sum(longTone(level, scaled(move, pair[0] * detune), length), longTone(level, scaled(move, pair[1] * detune), length));

const throbVoice = (pair: readonly [number, number], move: Signal, length: number, wobble: number): Stereo => {
  const voices = stereo(length);
  mixInto(voices, pairTone(pair, move, length, 1, 3), 0, { gain: 1 });
  mixInto(voices, pairTone(pair, move, length, 1.0014, 2), 0, { gain: 0.5, pan: -0.7 });
  mixInto(voices, pairTone(pair, move, length, 0.9986, 2), 0, { gain: 0.5, pan: 0.7 });
  const dirty = drive(scale(voices, 2.6), { shape: "tube", gainDb: 9, trimDb: -5 });
  const cutoff = new Float32Array(length);
  const gain = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const beat = 0.5 + 0.5 * Math.cos(2 * Math.PI * wobble * BEAT_HZ * sec);
    cutoff[index] = 420 + 2600 * beat ** 1.5 * Math.exp(-sec / 0.9);
    gain[index] = barsLeft(sec, 0.004) * barsLeft((length - index) / SR, 0.018) * (0.86 + 0.14 * Math.exp(-sec / 0.08));
  }
  const open = ladder(dirty, cutoff, { resonance: 0.32 });
  return scale(
    eq(highpass(open, 92, 24), [
      { kind: "bell", hz: 480, db: 3, q: 0.9 },
      { kind: "bell", hz: 1500, db: 4, q: 0.8 },
    ]),
    gain,
  );
};

const noteLevel = (note: Note): number => db((Math.min(1, note.vel / 0.8) - 1) * 14);

export const throbBass = (grid: Grid, notes: readonly Throb[]): Stereo => {
  const out = stereo(grid.length);
  const cache = new Map<string, Stereo>();
  for (const note of notes) {
    const start = grid.sample(note.step);
    const length = grid.sample(note.step + note.len) - start;
    const key = [note.midi, note.wobble, Math.round(length / 24), note.tag].join("/");
    let audio = cache.get(key);
    if (audio === undefined) {
      audio = throbVoice(pairOf(note.midi, note.wobble), steady(note, 1, length, SETTLE_DEPTH), length, note.wobble);
      cache.set(key, audio);
    }
    mixInto(out, audio, start, { gain: noteLevel(note) });
  }
  return out;
};

export const askingBass = (grid: Grid, notes: readonly Note[]): Stereo =>
  playAsk(grid, notes, 0.03, ({ note, semitones, heldSec, length }) => {
    const move = semitones.map((value) => 2 ** (value / 12));
    const growl = throbVoice(pairOf(note.midi, 2), move, length, 2);
    const base = tuned(note.midi);
    const deep = sine(move.map((value) => value * base), length);
    const shape = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      shape[index] = barsLeft(index / SR, 0.006) * clamp((heldSec + 0.025 - index / SR) / 0.025, 0, 1);
    }
    const mixed = stereo(length);
    mixInto(mixed, scale(growl, shape), 0, { gain: 1 });
    mixInto(mixed, scale(deep, shape), 0, { gain: 0.6 });
    return mixed;
  }, { depth: SETTLE_DEPTH });

export const reeseBass = (grid: Grid, notes: readonly Throb[]): Stereo => {
  const out = stereo(grid.length);
  const chance = random("reese");
  const detunes = [
    { cents: 0, pan: 0, gain: 0.9, drift: 0 },
    { cents: 9, pan: -0.8, gain: 0.55, drift: -0.03 },
    { cents: -9, pan: 0.8, gain: 0.55, drift: 0.03 },
  ];
  for (const note of notes) {
    const start = grid.sample(note.step);
    const length = grid.sample(note.step + note.len) - start;
    const voices = stereo(length);
    const move = steady(note, 1, length, SETTLE_DEPTH);
    for (const voice of detunes) {
      const pair = pairOf(note.midi, note.wobble * (1 + voice.drift));
      mixInto(voices, pairTone(pair, move, length, 2 ** (voice.cents / 1200), 3), 0, { gain: voice.gain, pan: voice.pan });
    }
    const dirty = drive(scale(voices, 3), { shape: "tanh", gainDb: 13, trimDb: -6 });
    const cutoff = new Float32Array(length);
    const gain = new Float32Array(length);
    const peak = 1500 + 2200 * note.vel;
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      const beat = 0.5 + 0.5 * Math.cos(2 * Math.PI * note.wobble * BEAT_HZ * sec);
      cutoff[index] = 380 + peak * (0.25 + 0.75 * beat) * Math.exp(-sec / 0.55);
      gain[index] = barsLeft(sec, 0.003) * barsLeft((length - index) / SR, 0.015);
    }
    const opened = ladder(dirty, cutoff, { resonance: 0.28, drive: 1.2 });
    const moved = phaser(opened, { center: 500 + 900 * chance.next(), stages: 4, feedback: 0.25, mix: 0.3 });
    mixInto(out, scale(highpass(moved, 95, 24), gain), start, { gain: noteLevel(note) });
  }
  return eq(out, [
    { kind: "bell", hz: 230, db: 2, q: 0.9 },
    { kind: "bell", hz: 1250, db: 3, q: 0.8 },
    { kind: "highShelf", hz: 5000, db: 2 },
  ]);
};
