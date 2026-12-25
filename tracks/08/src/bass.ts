import { join } from "node:path";
import {
  clamp,
  comb,
  compress,
  db,
  drive,
  eq,
  follow,
  highpass,
  hz,
  lowpass,
  mixInto,
  noise,
  normalize,
  random,
  sample,
  SAW,
  scale,
  SETTLE_HZ,
  settledGain,
  squash,
  SR,
  stereo,
  sum,
  svf,
  toMono,
  unison,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS, calming, recorded } from "./band.ts";
import { SUNG_LEAD } from "./score.ts";
import type { Phrase } from "./second.ts";
import { growl, level, read, subTone, type Curve, type Growl, type Mouth } from "./synth.ts";

export const BEAT_HZ = 176 / 60;

type Gesture = (midi: number, sec: number, vel: number) => Growl;

const slideIn = (midi: number, from: number, ms: number): Curve => [
  [0, midi + from],
  [ms / 1000, midi],
];

const stretch = (sec: number, path: ReadonlyArray<readonly [number, Mouth[number][1]]>): Mouth =>
  path.map(([at, vowel]) => [at * sec, vowel] as const);
const along = (sec: number, points: Curve): Curve => points.map(([at, value]) => [at * sec, value] as const);

const calmed = (midi: number, sec: number, depth: number): Curve =>
  Array.from({ length: Math.ceil(sec / 0.008) + 2 }, (_, index) => [index * 0.008, midi + depth * calming(index * 0.008)] as const);

const GESTURES: Record<string, Gesture> = {
  settle: (midi, sec) => ({
    sec,
    pitch: calmed(midi, sec, 1.4),
    mouth: stretch(sec, [[0, "ah"], [0.45, "ih"], [1, "ng"]]),
    index: along(sec, [[0, 7], [0.4, 5], [1, 2.2]]),
    drive: 3,
    settle: { hz: SETTLE_HZ, depth: 0.92, mouth: 0.5 },
  }),
  cau: (midi, sec) => ({
    sec,
    pitch: slideIn(midi, 2, 26),
    mouth: stretch(sec, [[0, "u"], [0.22, "aw"], [0.62, "aw"], [1, "u"]]),
    index: along(sec, [[0, 1.4], [0.2, 4], [0.7, 3], [1, 1]]),
  }),
  by: (midi, sec) => ({
    sec,
    pitch: slideIn(midi, 1, 18),
    mouth: stretch(sec, [[0, "o"], [0.16, "ah"], [0.55, "ae"], [1, "ee"]]),
    index: along(sec, [[0, 2.4], [0.15, 5], [0.6, 3.6], [1, 2]]),
  }),
  dan: (midi, sec) => ({
    sec,
    pitch: [[0, midi - 1], [0.045, midi - 1], [0.095, midi]],
    mouth: stretch(sec, [[0, "uh"], [0.2, "ah"], [0.75, "ah"], [1, "aw"]]),
    index: along(sec, [[0, 2], [0.16, 6.4], [0.6, 5.2], [1, 2.6]]),
    drive: 3.2,
  }),
  cing: (midi, sec) => ({
    sec,
    pitch: slideIn(midi, 1.5, 24),
    mouth: stretch(sec, [[0, "eh"], [0.14, "ih"], [0.5, "ih"], [1, "ng"]]),
    index: along(sec, [[0, 4.6], [0.3, 3.4], [0.6, 2.2], [1, 0.5]]),
  }),
  yoi: (midi, sec) => ({
    sec,
    pitch: [[0, midi - 3], [sec * 0.3, midi], [sec, midi]],
    mouth: stretch(sec, [[0, "u"], [0.3, "aw"], [0.62, "ae"], [1, "ee"]]),
    index: along(sec, [[0, 0.8], [0.35, 6.2], [0.7, 5], [1, 2.4]]),
    sharp: 6.5,
  }),
  wow: (midi, sec) => ({
    sec,
    pitch: [[0, midi], [sec * 0.55, midi], [sec, midi - 2]],
    mouth: stretch(sec, [[0, "u"], [0.34, "ah"], [0.62, "o"], [1, "u"]]),
    index: along(sec, [[0, 0.8], [0.34, 6], [1, 0.8]]),
  }),
  trip: (midi, sec) => ({
    sec,
    pitch: slideIn(midi, 2, 30),
    mouth: stretch(sec, [[0, "aw"], [0.5, "ah"], [1, "ee"]]),
    index: along(sec, [[0, 6], [1, 6.5]]),
    wobble: { hz: BEAT_HZ * 3, depth: 0.94, phase: 0.5, mouth: 0.5 },
  }),
  six: (midi, sec) => ({
    sec,
    pitch: [[0, midi], [sec, midi]],
    mouth: stretch(sec, [[0, "ah"], [1, "ih"]]),
    index: along(sec, [[0, 6.5], [1, 5]]),
    wobble: { hz: BEAT_HZ * 6, depth: 0.92, phase: 0.5, mouth: 0.45 },
  }),
  chop: (midi, sec) => ({
    sec,
    pitch: [[0, midi], [sec * 0.5, midi], [sec, midi - 5]],
    mouth: stretch(sec, [[0, "ah"], [0.5, "ae"], [1, "o"]]),
    index: along(sec, [[0, 6.5], [1, 3]]),
    chop: { hz: BEAT_HZ * 4, depth: 1 },
  }),
  slam: (midi, sec) => ({
    sec,
    pitch: [[0, midi + 7], [0.04, midi], [sec, midi]],
    mouth: stretch(sec, [[0, "ae"], [0.3, "ah"], [1, "o"]]),
    index: along(sec, [[0, 8], [0.2, 5.5], [1, 1.5]]),
    drive: 3.4,
  }),
  leap: (midi, sec) => ({
    sec,
    pitch: [[0, midi - 14], [0.03, midi - 12], [0.1, midi], [sec, midi + 0.6]],
    mouth: stretch(sec, [[0, "o"], [0.3, "ah"], [0.7, "ae"], [1, "ee"]]),
    index: along(sec, [[0, 3], [0.3, 7.5], [1, 7]]),
    drive: 3.6,
    release: 0.012,
  }),
  walk: (midi, sec) => ({
    sec,
    pitch: slideIn(midi, 3, 22),
    mouth: stretch(sec, [[0, "o"], [0.24, "ah"], [1, "o"]]),
    index: along(sec, [[0, 5.5], [0.3, 3.4], [1, 1.4]]),
    body: 0.6,
  }),
  dive: (midi, sec) => ({
    sec,
    pitch: [[0, midi + 12], [sec * 0.35, midi + 5], [sec, midi - 7]],
    mouth: stretch(sec, [[0, "ee"], [0.4, "ae"], [1, "u"]]),
    index: along(sec, [[0, 7], [1, 2]]),
  }),
};
export type Word = keyof typeof GESTURES;

export const talk = (grid: Grid, notes: readonly Note[], options: Partial<Growl> = {}): Stereo => {
  const out = stereo(grid.length);
  const loose = random("talk");
  for (const note of notes) {
    const gesture = GESTURES[note.tag ?? "slam"] ?? GESTURES["slam"]!;
    const spec = { ...gesture(note.midi, grid.sec(note.len), note.vel), ...options };
    const lift = 1 + loose.range(-0.07, 0.07);
    const voice = growl({ ...spec, index: spec.index.map(([at, value]) => [at, value * lift] as const) });
    mixInto(out, level(voice, -18, 0.09), grid.sample(note.step), { gain: db((note.vel - 1) * 14) });
  }
  return out;
};

export const park = (audio: Stereo): Stereo => {
  const firm = compress(highpass(audio, 105, 24), { thresholdDb: -20, ratio: 3.5, attackMs: 4, releaseMs: 70, makeupDb: 5 });
  const hot = drive(firm, { shape: "tanh", gainDb: 7, trimDb: -4 });
  return eq(squash(hot, { amount: 0.45 }), [
    { kind: "bell", hz: 230, db: -1.5, q: 0.9 },
    { kind: "bell", hz: 520, db: -1.5, q: 1.2 },
    { kind: "bell", hz: 1450, db: 2, q: 0.9 },
    { kind: "highCut", hz: 9500, slope: 12 },
  ]);
};

export const behindWalls = (audio: Stereo): Stereo => {
  const boxed = eq(lowpass(highpass(audio, 120, 24), 1500, 12), [
    { kind: "bell", hz: 300, db: 3, q: 1.6 },
    { kind: "bell", hz: 740, db: 4, q: 2.2 },
  ]);
  const pane = (channel: Float32Array, seed: string, hertz: number): Float32Array => {
    const dice = random(seed);
    const out = new Float32Array(channel.length);
    let slow = 0;
    for (let index = 0; index < channel.length; index += 1) {
      const push = channel[index]!;
      slow += 0.004 * (Math.abs(push) - slow);
      const strike = Math.max(0, push - slow * 0.9);
      out[index] = strike * (0.55 + 0.9 * (dice.next() - 0.5));
    }
    return comb(svf(out, "band", hertz, 1.4), hertz * 0.5, { feedback: 0.72, dampingHz: 5200 });
  };
  const rattle = {
    left: pane(boxed.left, "pane/left", 1750),
    right: pane(boxed.right, "pane/right", 2140),
  };
  const together = sum(drive(boxed, { shape: "tube", gainDb: 8, trimDb: -5 }), scale(highpass(rattle, 900, 12), 2.4));
  return compress(together, { thresholdDb: -20, ratio: 4, attackMs: 3, releaseMs: 60, makeupDb: 5 });
};

export const deep = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  for (const note of notes) {
    const sec = grid.sec(note.len);
    const from = note.tag === "drop" ? 12 : note.glide === true ? 3 : 0;
    const pitch: Curve =
      note.tag === "rise"
        ? [[0, note.midi - 12], [sec, note.midi]]
        : from === 0
        ? [[0, note.midi]]
        : note.tag === "drop"
          ? [[0, note.midi + from], [0.07, note.midi + 1], [0.16, note.midi]]
          : [[0, note.midi - from], [0.06, note.midi]];
    const tone = subTone({ sec, pitch, warmth: 0.2 });
    mixInto(out, note.tag === "settle" ? scale(tone, settledGain(tone.length, { depthDb: 7 })) : tone, grid.sample(note.step), { gain: 0.5 * db((note.vel - 1) * 12) });
  }
  return out;
};

type Blast = { bend: (at: number, sec: number) => number; open: Curve; throb?: number; calm?: number };

const BLASTS: Record<string, Blast> = {
  boo: {
    bend: (at, sec) => -2.4 * Math.exp(-at / 0.03) - 1.1 * clamp((at - sec * 0.72) / (sec * 0.28), 0, 1) ** 2,
    open: [[0, 500], [0.18, 3600], [0.6, 2300], [1, 900]],
  },
  lift: {
    bend: (at, sec) => (at < sec * 0.34 ? -1 : -(1 - clamp((at - sec * 0.34) / 0.045, 0, 1))),
    open: [[0, 900], [0.34, 1500], [0.55, 5200], [1, 2600]],
  },
  stab: { bend: (at) => 3 * Math.exp(-at / 0.012), open: [[0, 4600], [0.4, 2600], [1, 1300]] },
  fall: {
    bend: (at, sec) => 2 * Math.exp(-at / 0.014) - 7 * clamp((at - sec * 0.42) / (sec * 0.58), 0, 1) ** 1.5,
    open: [[0, 5000], [0.4, 3400], [1, 700]],
  },
  wob: { bend: (at) => 2 * Math.exp(-at / 0.014), open: [[0, 4800], [1, 4800]], throb: 3 },
  leap: { bend: (at) => -12 * Math.exp(-at / 0.03), open: [[0, 1200], [0.6, 6500], [1, 6500]] },
  settle: { bend: (at) => 2 * Math.exp(-at / 0.014) + 1.2 * calming(at), open: [[0, 5200], [0.5, 3600], [1, 1500]], calm: 0.88 },
};

export const foghorn = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const loose = random("foghorn");
  for (const note of notes) {
    const blast = BLASTS[note.tag ?? "stab"] ?? BLASTS["stab"]!;
    const sec = grid.sec(note.len);
    const release = 0.03;
    const length = Math.round((sec + release) * SR);
    const { audio, pitch } = recorded(note.midi <= 45 ? "foghorn" : "trombone", note.midi);
    const rate = new Float32Array(length);
    const cutoff = new Float32Array(length);
    const swell = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const at = index / SR;
      const turns = SETTLE_HZ * at;
      const calm = (blast.calm ?? 0) * 2 ** -turns * (0.5 - 0.5 * Math.cos(2 * Math.PI * turns));
      const wave = (blast.throb === undefined ? 1 : 0.5 + 0.5 * Math.cos(2 * Math.PI * BEAT_HZ * blast.throb * at)) * (1 - calm);
      rate[index] = 2 ** ((note.midi - pitch + blast.bend(at, sec)) / 12);
      cutoff[index] = read(blast.open, at / sec) * (0.22 + 0.78 * wave);
      swell[index] = Math.min(1, at / 0.003) * (at < sec ? 1 : Math.cos(((at - sec) / release) * (Math.PI / 2)) ** 2) * (0.35 + 0.65 * wave);
    }
    const horn = varispeed(audio, rate);
    const low = varispeed(audio, rate.map((value) => value * 1.006));
    const pair = { left: new Float32Array(length), right: new Float32Array(length) };
    for (let index = 0; index < length; index += 1) {
      pair.left[index] = 0.72 * horn[index]! + 0.28 * low[index]!;
      pair.right[index] = 0.28 * horn[index]! + 0.72 * low[index]!;
    }
    const edge = drive(highpass(pair, 70, 12), { shape: "tanh", gainDb: 26, trimDb: -4 });
    const folded = drive(edge, { shape: "sine", gainDb: 4 + loose.range(0, 1.5), mix: 0.45 });
    const mouth = eq(lowpass(folded, cutoff, 24), [
      { kind: "bell", hz: 640, db: 5, q: 1.3 },
      { kind: "bell", hz: 1500, db: 3, q: 1.2 },
    ]);
    mixInto(out, level(scale(mouth, swell), -18, 0.09), grid.sample(note.step), { gain: db((note.vel - 1) * 14) });
  }
  return out;
};

export const brassy = (audio: Stereo): Stereo => {
  const firm = compress(highpass(audio, 88, 24), { thresholdDb: -20, ratio: 3.5, attackMs: 5, releaseMs: 80, makeupDb: 5 });
  return eq(squash(drive(firm, { shape: "tanh", gainDb: 6, trimDb: -3 }), { amount: 0.4 }), [
    { kind: "bell", hz: 230, db: 1.5, q: 0.8 },
    { kind: "bell", hz: 2600, db: 2, q: 0.8 },
    { kind: "highCut", hz: 10500, slope: 12 },
  ]);
};

const BANDS = 26;

const vocode = (voice: Float32Array, carrier: Stereo): Stereo => {
  const out = stereo(voice.length);
  const bright = eq(voice, [{ kind: "highShelf", hz: 2300, db: 9 }]);
  for (let band = 0; band < BANDS; band += 1) {
    const center = 130 * (10500 / 130) ** (band / (BANDS - 1));
    const q = 3.6;
    const heard = svf(svf(bright, "band", center, q), "band", center, q);
    const shape = follow(heard.map(Math.abs), 2.5, 13);
    const tone = svf(svf(carrier, "band", center, q), "band", center, q);
    const power = follow(tone.left.map((value, index) => Math.abs(value) + Math.abs(tone.right[index]!)), 8, 40);
    for (let index = 0; index < voice.length; index += 1) {
      const gain = shape[index]! / (power[index]! + 0.004);
      out.left[index]! += tone.left[index]! * gain;
      out.right[index]! += tone.right[index]! * gain;
    }
  }
  return out;
};

export const speak = (grid: Grid, phrases: readonly Phrase[], tunes: Record<string, readonly number[]>): Stereo => {
  const out = stereo(grid.length);
  const made = new Map<string, Stereo>();
  for (const phrase of phrases) {
    let line = made.get(phrase.name);
    if (line === undefined) {
      const voice = toMono(sample(join(ASSETS, "chant", phrase.name + ".wav")));
      const tune = tunes[phrase.name]!;
      const places = [0, 3.12, 6, 10];
      const pitch = new Float32Array(voice.length);
      for (let index = 0; index < pitch.length; index += 1) {
        const step = index / SR / grid.stepSec - SUNG_LEAD;
        const now = places.findLastIndex((place) => step >= place);
        const wanted = tune[Math.max(0, now)]!;
        const before = now <= 0 ? wanted - 2 : tune[now - 1]!;
        const passed = (step - places[Math.max(0, now)]!) * grid.stepSec;
        pitch[index] = hz(wanted + (before - wanted) * Math.exp(-Math.max(0, passed) / 0.018));
      }
      const saws = unison(SAW, pitch, voice.length, { voices: 5, cents: 16, spread: 0.6, seed: phrase.name });
      const deepSaws = unison(SAW, pitch.map((value) => value / 2), voice.length, { voices: 2, cents: 5, spread: 0.1, seed: phrase.name + "/low" });
      const breath = noise(voice.length, random("breath"), "white");
      const carrier = drive(sum(saws, scale(deepSaws, 0.8), scale(breath, 0.22)), { shape: "tanh", gainDb: 6 });
      const spoken = normalize(vocode(voice, carrier), -1);
      line = normalize(sum(spoken, scale(voice, 0.28)), -1);
      made.set(phrase.name, line);
    }
    const start = grid.sample(phrase.step);
    if (phrase.cuts === undefined) {
      mixInto(out, line, start - Math.round(SUNG_LEAD * grid.stepSec * SR), { gain: phrase.vel });
      continue;
    }
    for (const [to, from, len] of phrase.cuts) {
      const ahead = 0.028;
      const begin = Math.round(((from === 3 ? 3.12 : from) + SUNG_LEAD) * grid.stepSec * SR - ahead * SR);
      const size = Math.round((len * grid.stepSec + ahead) * SR);
      const slice = { left: line.left.slice(begin, begin + size), right: line.right.slice(begin, begin + size) };
      const swung = to % 2 === 1 ? 0.12 : 0;
      mixInto(out, fadeEdges(slice), start + Math.round((to + swung) * grid.stepSec * SR - ahead * SR), { gain: phrase.vel });
    }
  }
  return out;
};

const fadeEdges = (audio: Stereo): Stereo => {
  const edge = Math.round(0.006 * SR);
  const size = audio.left.length;
  for (const channel of [audio.left, audio.right]) {
    for (let index = 0; index < Math.min(edge, size); index += 1) {
      channel[index]! *= index / edge;
      channel[size - 1 - index]! *= index / edge;
    }
  }
  return audio;
};
