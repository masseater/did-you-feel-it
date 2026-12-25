import {
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  lerp,
  lowpass,
  mixInto,
  noise,
  normalize,
  oscillate,
  pan,
  random,
  reverb,
  reverse,
  scale,
  settle,
  sine,
  SR,
  stereo,
  sum,
  svf,
  tableFromHarmonics,
  toMono,
  toStereo,
  trimStart,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { rideDb, type Move } from "./motion.ts";
import { hornNotes, panOf, swellNotes } from "./music.ts";
import { asset, PASSES, type Pass } from "./plan.ts";

const HORNS = [36, 39, 43, 46, 50, 53, 57, 60, 74, 77] as const;
const TROMBONES = [41, 46, 50, 53, 60, 63, 65] as const;

const closest = (list: readonly number[], midi: number): number =>
  list.reduce((best, item) => (Math.abs(item - midi) < Math.abs(best - midi) ? item : best));

const evened = (audio: Float32Array): Float32Array => {
  const cell = Math.round(0.012 * SR);
  const levels: number[] = [];
  for (let start = 0; start < audio.length; start += cell) {
    let power = 0;
    const end = Math.min(audio.length, start + cell * 2);
    for (let index = start; index < end; index += 1) power += audio[index]! ** 2;
    levels.push(Math.sqrt(power / Math.max(1, end - start)));
  }
  const top = Math.max(...levels);
  const gains = levels.map((level) => Math.min(6, (top * 0.8) / Math.max(level, top * 0.02)));
  const out = new Float32Array(audio.length);
  for (let index = 0; index < audio.length; index += 1) {
    const place = index / cell;
    const whole = Math.min(gains.length - 1, Math.floor(place));
    const next = Math.min(gains.length - 1, whole + 1);
    out[index] = audio[index]! * lerp(gains[whole]!, gains[next]!, place - whole);
  }
  return out;
};

const loaded = new Map<string, Float32Array>();
const breathOf = (name: string): Float32Array => {
  const known = loaded.get(name);
  if (known !== undefined) return known;
  const mono = normalize(evened(toMono(trimStart(asset("horn/" + name + ".flac"), -20, 4))));
  loaded.set(name, mono);
  return mono;
};

const CONCH = tableFromHarmonics(
  (harmonic) => (harmonic > 24 ? 0 : harmonic ** -2.3),
  (harmonic) => (harmonic > 48 ? 0 : harmonic ** -1.25 * (harmonic % 2 === 0 ? 1.1 : 0.95)),
  (harmonic) => (harmonic > 90 ? 0 : harmonic ** -0.85),
);

const easeOut = (amount: number): number => 1 - (1 - Math.min(1, Math.max(0, amount))) ** 3;

export const call = (midi: number, heldSec: number, options: { slideFrom?: number; octave: number; seed: string }): Float32Array => {
  const length = Math.round((heldSec + 0.22) * SR);
  const source = random("05/horn/" + options.seed);
  const from = options.slideFrom ?? -1.1;
  const slideSec = options.slideFrom === undefined ? 0.1 : 0.085;
  const bendAt = new Float32Array(length);
  const loud = new Float32Array(length);
  const open = new Float32Array(length);
  const attack = options.slideFrom === undefined ? 0.028 : 0.04;
  const swing = settle(length, { depth: options.slideFrom === undefined ? 0 : 1.15, delaySec: 0.045 });
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const falling = Math.max(0, (sec - heldSec + 0.05) / 0.25);
    const passing = lerp(0.07, -0.13, Math.min(1, sec / Math.max(0.6, heldSec)));
    bendAt[index] = from * (1 - easeOut(sec / slideSec)) + swing[index]! + (heldSec > 0.9 ? passing : 0) - falling * 0.9;
    const rise = Math.min(1, sec / attack);
    const swell = heldSec > 1 ? 0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, sec / heldSec)) : 1;
    const accent = 1 + 0.28 * Math.exp(-sec / 0.09);
    const release = sec < heldSec ? 1 : Math.max(0, 1 - (sec - heldSec) / 0.2) ** 2;
    loud[index] = rise * swell * accent * release * (1 + 0.22 * swing[index]!);
    open[index] = Math.min(1, Math.max(0, 0.36 + 0.34 * Math.exp(-sec / 0.13) + 0.16 * (swell - 0.8) * 5 + 0.3 * swing[index]!)) * release;
  }
  const frequency = new Float32Array(length);
  const below = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    frequency[index] = hz(midi + bendAt[index]!);
    below[index] = frequency[index]! / 2;
  }

  const blown = (name: string, zone: number, shift: number): Float32Array => {
    const speeds = new Float32Array(length);
    for (let index = 0; index < length; index += 1) speeds[index] = 2 ** ((midi + shift - zone + bendAt[index]!) / 12);
    return varispeed(breathOf(name + "_" + String(zone)), speeds);
  };
  const horn = blown("horn", closest(HORNS, midi), 0);
  const trombone = blown("trombone", closest(TROMBONES, midi - 12), -12);
  const shell = oscillate(CONCH, frequency, length, { position: open });
  const deep = oscillate(CONCH, below, length, { position: 0.42 });
  const pure = sine(frequency, length);
  const air = svf(noise(length, source, "pink"), "band", Math.min(9000, hz(midi) * 3.2), 1.4);

  const mixed = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const puff = Math.exp(-(index / SR) / 0.05);
    mixed[index] =
      loud[index]! *
      (horn[index]! * 0.62 +
        trombone[index]! * 0.42 * options.octave +
        shell[index]! * 0.34 +
        deep[index]! * 0.26 * options.octave +
        pure[index]! * 0.16 +
        air[index]! * (0.1 + 0.55 * puff));
  }
  const body = eq(drive(mixed, { shape: "tube", gainDb: 5, trimDb: -3, bias: 0.08 }), [
    { kind: "lowCut", hz: Math.max(70, hz(midi - 12) * 0.8), slope: 24 },
    { kind: "bell", hz: 480, db: 2.5, q: 0.9 },
    { kind: "bell", hz: 1350, db: 3.5, q: 0.8 },
    { kind: "bell", hz: 2900, db: 2, q: 1 },
    { kind: "highCut", hz: 8200, slope: 12 },
  ]);
  return fade(normalize(body, -3), 0.002, 0.03);
};

const passAt = (step: number): Pass =>
  PASSES.findLast((pass) => step >= pass.bar * 16) ?? PASSES[0]!;

export const renderHorn = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const note of hornNotes) {
    const start = grid.sample(note.step);
    if (start > grid.length || start < -6 * SR) continue;
    const pass = passAt(note.step);
    const position = note.place;
    const long = position % 2 === 1;
    const octave = [1, 0.75, 0.6, 0.35, 0.2, 0.5, 0][pass.index] ?? 0;
    const audio = call(note.midi, grid.sec(note.len) * (long ? 0.94 : 1), {
      ...(long ? { slideFrom: -3 } : {}),
      octave,
      seed: String(note.step),
    });
    const turned = pass.backward ? fade(reverse(audio), 0.02, 0.005) : audio;
    const far = lowpass(turned, pass.darkHz, 12);
    const span = far.length;
    const travel = new Float32Array(span);
    const [begin, end] = pass.backward ? [position + 0.45, position - 0.45] : [position - 0.45, position + 0.45];
    const own = note.step < (pass.bar + 8) * 16 ? 0 : 0.82;
    for (let index = 0; index < span; index += 1) travel[index] = panOf(begin + ((end - begin) * index) / span, own);
    const at = pass.backward ? grid.sample(note.step + note.len) - span : start;
    mixInto(out, pan(toStereo(far), travel), at, { gain: db((note.vel - 1) * 18) });
  }
  return out;
};

export const renderSwell = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const note of swellNotes) {
    const start = grid.sample(note.step);
    if (start > grid.length || start < -8 * SR) continue;
    const held = grid.sec(note.len);
    const fromRight = note.step >= 164 * 16;
    const near = call(note.midi, held, { octave: 1, seed: "swell" + String(note.step) });
    const high = call(note.midi + 12, held, { octave: 0, seed: "swell/high" + String(note.step) });
    const length = near.length;
    const level = new Float32Array(length);
    const open = new Float32Array(length);
    const place = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const amount = Math.min(1, index / (held * SR));
      level[index] = db(-34 * (1 - amount) ** 1.15);
      open[index] = 240 * 26 ** (amount ** 1.5);
      place[index] = (fromRight ? 1 : -1) * 0.8 * (1 - amount ** 2);
    }
    const mixed = lowpass(scale(sum(near, scale(high, db(-7))), level), open, 24);
    mixInto(out, pan(toStereo(mixed), place), start, { gain: note.vel });
  }
  return out;
};

const swap = (audio: Stereo): Stereo => ({ left: audio.right, right: audio.left });

const delayed = (audio: Stereo, frames: number): Stereo => {
  const out = stereo(audio.left.length);
  mixInto(out, audio, frames);
  return out;
};

const edges = (value: (pass: Pass) => number): Move[] =>
  PASSES.flatMap((pass): Move[] => [
    [pass.bar * 16 + 0.25, value(pass)],
    [(pass.bar + pass.bars) * 16 - 0.25, value(pass)],
  ]);

export const distance = (audio: Stereo, grid: Grid): Stereo => {
  const dry = scale(audio, rideDb(grid, edges((pass) => pass.awayDb)));
  const send = scale(audio, rideDb(grid, edges((pass) => pass.awayDb + pass.wetDb)));
  const answer = lowpass(scale(delayed(swap(send), Math.round(grid.stepSec * 12 * SR)), db(-5)), 1700, 12);
  const hall = reverb(highpass(sum(send, answer), 170, 12), {
    decaySec: 5.2,
    size: 1.5,
    preDelayMs: 38,
    dampHz: 4200,
    lowCutHz: 190,
  });
  return sum(dry, answer, hall);
};
