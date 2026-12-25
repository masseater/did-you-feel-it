import { readFileSync } from "node:fs";
import {
  chorus,
  clip,
  curve,
  db,
  drive,
  eq,
  fade,
  follow,
  gained,
  highpass,
  hz,
  linkedPeak,
  loopTo,
  lowpass,
  mapStereo,
  mixInto,
  normalize,
  pan,
  pitched,
  random,
  reverb,
  SAW,
  scale,
  seconds,
  settled,
  sine,
  slice,
  SR,
  stereo,
  sum,
  svf,
  trimStart,
  unison,
  varispeed,
  width,
  type AskVoice,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { asset, assetPath, memo } from "./assets.ts";
import { beam, passing } from "./light.ts";
import { sec } from "./plan.ts";
import { readSeed } from "./seed.ts";
import { STAR } from "./voice.ts";

const ARRIVED = Date.UTC(2004, 11, 27, 21, 30, 26) / 1000 + 0.68;
export const SPEED = 80;

const earth = memo((): { audio: Stereo; flareSec: number } => {
  const traces = readSeed(readFileSync(assetPath("earth/bk").replace(/\.\w+$/u, ".mseed")));
  const north = (station: string): { sound: Float32Array; startSec: number } => {
    const trace = traces.find((item) => item.station === station && item.channel === "BT2");
    if (trace === undefined) throw new Error("記録がありません: " + station);
    const still = new Float32Array(trace.samples.length);
    let slow = trace.samples[0] ?? 0;
    trace.samples.forEach((value, index) => {
      slow += 0.12 * (value - slow);
      still[index] = value - slow;
    });
    return { sound: varispeed(still, (trace.rate * SPEED) / SR), startSec: trace.startSec };
  };
  const parkfield = north("PKD");
  const hollister = north("SAO");
  const length = Math.min(parkfield.sound.length, hollister.sound.length);
  const both = {
    left: parkfield.sound.slice(0, length),
    right: hollister.sound.slice(0, length).map((value) => -value),
  };
  return { audio: normalize(both, 0), flareSec: (ARRIVED - parkfield.startSec) / SPEED };
});

export const moment = (spanSec: number): Float32Array => {
  const { audio, flareSec } = earth();
  const from = flareSec - (spanSec * 0.3) / SPEED;
  return audio.left.slice(seconds(from), seconds(from + spanSec / SPEED));
};

export type Window = { from: number; to: number; flareAt?: number; gainDb: number; fadeIn?: number; fadeOut?: number; ringDb?: number };

const expanded = (audio: Stereo, thresholdDb: number, amount: number): Stereo => {
  const level = follow(linkedPeak(audio), 0.2, 28);
  const threshold = db(thresholdDb);
  return scale(audio, level.map((value) => Math.min(1, (value + 1e-6) / threshold) ** amount));
};

export const earthField = (grid: Grid, windows: readonly Window[]): Stereo => {
  const { audio, flareSec } = earth();
  const out = stereo(grid.length);
  for (const window of windows) {
    const start = grid.sample(window.from);
    const length = grid.sample(window.to) - start;
    const offset = window.flareAt === undefined ? seconds(1) : seconds(flareSec) - (grid.sample(window.flareAt) - start);
    const piece = slice(audio, Math.max(0, offset), Math.max(0, offset) + length);
    const open = eq(piece, [
      { kind: "lowCut", hz: 260, slope: 24 },
      { kind: "highShelf", hz: 1200, db: 5 },
    ]);
    const ticks = expanded(open, -13, 1.1);
    const ring = gained(svf(piece, "band", 628, 16), window.ringDb ?? 0);
    const mix = fade(sum(ticks, ring), window.fadeIn ?? 0.5, window.fadeOut ?? 0.3);
    mixInto(out, mix, start, { gain: db(window.gainDb) });
  }
  return out;
};

const MODES: ReadonlyArray<readonly [ratio: number, level: number, decaySec: number, beatHz: number, depth: number]> = [
  [1, 1, 3.4, 0, 0],
  [150 / 92.5, 0.34, 2.2, 18, 0.35],
  [625 / 92.5, 0.3, 1.5, 26, 0.45],
  [720 / 92.5, 0.09, 1.1, 30, 0.4],
  [1840 / 92.5, 0.15, 0.8, 30, 0.5],
  [2384 / 92.5, 0.05, 0.5, 26, 0.4],
];

export const bellTone = (frequency: Float32Array, length: number): Stereo => {
  const base = frequency[0]!;
  const travelled = new Float64Array(length);
  let turn = 0;
  for (let index = 0; index < length; index += 1) {
    travelled[index] = turn;
    turn += frequency[index]! / SR;
  }
  const side = (detune: number, seed: string): Float32Array => {
    const out = new Float32Array(length);
    const dice = random("bell/" + seed);
    for (const [ratio, level, decay, beatHz, depth] of MODES) {
      const phase = ratio > 1 ? dice.next() : 0;
      const stretch = ratio * (1 + detune * (0.4 + ratio * 0.02));
      for (let index = 0; index < length; index += 1) {
        const time = index / SR;
        const shake = 1 - depth * (0.5 - 0.5 * Math.cos(2 * Math.PI * beatHz * time));
        out[index]! += Math.sin(2 * Math.PI * (travelled[index]! * stretch + phase)) * level * shake * Math.exp(-time / decay) * Math.min(1, time / 0.003);
      }
    }
    return out;
  };
  const ring = { left: side(-0.0007, "left"), right: side(0.0007, "right") };
  const strike = normalize(highpass(pitched(trimStart(asset("metal/anvil"), -26, 0.3), -7 + 12 * Math.log2(base / 185) * 0.5), 1200, 24), -20);
  const out = stereo(length);
  mixInto(out, ring, 0);
  mixInto(out, fade(slice(strike, 0, seconds(0.5)), 0, 0.4), 0);
  return normalize(fade(out, 0, Math.min(0.6, length / SR / 3)), 0);
};

export const bellVoice = (note: Note): Stereo => {
  const length = seconds(sec(note.len) + 2.2);
  return bellTone(settled(hz(note.midi), length, { depth: 0.35 }), length);
};

export const bellQuestion = ({ frequency, heldSec, length, note }: AskVoice): Stereo => {
  const ring = bellTone(frequency, length);
  const last = heldSec > sec(4);
  return scale(ring, curve([[0, 0.5], [heldSec, 0.5], [last ? length / SR : heldSec + 0.12, 0, 2]], length).map((value) => value * (0.7 + 0.3 * note.vel)));
};

export const choirVoice = (note: Note, morph = 0, voices = 5): Stereo => {
  const attack = Math.min(1.2, sec(note.len) * 0.45);
  const on = sec(note.len);
  const length = seconds(on + 1.2);
  const raw = unison(SAW, settled(hz(note.midi), length, { depth: 0.5, delaySec: voices === 1 ? 0 : 0.05 }), length, {
    voices,
    cents: 13,
    spread: 0.9,
    seed: "choir" + String(note.midi),
  });
  const mouth = STAR.e.map((value, part) => value * (STAR.a[part]! / value) ** morph);
  const sung = sum(
    ...mouth.map((frequency, part) => gained(svf(raw, "band", frequency, [6, 9, 10, 9][part]!), [0, -3, -8, -13][part]!)),
    gained(lowpass(raw, 320, 24), -9),
  );
  const level = curve(
    [
      [0, 0],
      [attack, 1, 1.2],
      [on * 0.8, 0.85],
      [on + 1.1, 0, 2.5],
    ],
    length,
  );
  return normalize(scale(chorus(sung, { mix: 0.35, rateHz: 0.3 }), level), 0);
};

export const summitVoice = (note: Note): Stereo => {
  const on = sec(note.len);
  const length = seconds(on + 0.35);
  const raw = unison(SAW, settled(hz(note.midi), length, { depth: 0.5, delaySec: 0.05 }), length, {
    voices: 8,
    cents: 15,
    spread: 1,
    seed: "summit" + String(note.midi),
  });
  const sung = sum(
    ...STAR.a.map((frequency, part) => gained(svf(raw, "band", frequency, [3, 4, 5, 6][part]!), [0, -2, -5, -9][part]!)),
    gained(lowpass(raw, 1800, 12), -8),
  );
  const level = curve(
    [
      [0, 0],
      [Math.min(0.22, on * 0.3), 1, 1],
      [on - 0.04, 0.9],
      [on + 0.3, 0, 2.5],
    ],
    length,
  );
  return normalize(scale(width(chorus(sung, { mix: 0.35, rateHz: 0.3 }), 1.9), level), 0);
};

export const veilVoice = (note: Note): Stereo => {
  const on = sec(note.len);
  const length = seconds(on + 0.6);
  const base = hz(note.midi);
  const radio = loopTo(normalize(highpass(asset("radio/chorus"), 300, 12), -3), length, 1.5);
  const ringing = sum(
    ...[1, 2, 3, 4, 6].map((ratio, part) => gained(svf(svf(radio, "band", base * ratio, 45), "band", base * ratio, 12), [6, 8, 6, 5, 4][part]!)),
  );
  const tone = lowpass(unison(SAW, base, length, { voices: 5, cents: 11, spread: 1, seed: "veil" + String(note.midi) }), 1400, 12);
  const level = curve(
    [
      [0, 0],
      [0.25, 1, 1],
      [on, 0.9],
      [on + 0.55, 0, 2.5],
    ],
    length,
  );
  return normalize(scale(chorus(sum(normalize(ringing, 0), gained(normalize(tone, 0), -5)), { mix: 0.4, rateHz: 0.22 }), level), 0);
};

export const heart = (note: Note): Stereo => {
  const length = seconds(sec(note.len));
  const base = hz(note.midi);
  const frequency = new Float32Array(length).map((_, index) => base * (1 + 1.6 * Math.exp(-index / SR / 0.018)));
  const tone = sine(frequency, length);
  const level = curve(
    [
      [0, 0],
      [0.004, 1],
      [0.09, 0.75],
      [Math.max(0.2, length / SR - 0.02), 0, 3],
    ],
    length,
  );
  const mono = drive(scale(tone, level), { shape: "tanh", gainDb: 5, bias: 0.15 });
  return { left: mono, right: mono.slice() };
};

export const sweepingLight = (grid: Grid, options: { from: number; to: number; main: number; side: number; floor?: number }): Stereo => {
  const source = loopTo(normalize(highpass(asset("radio/chorus"), 700, 24), -3), grid.length, 1.5);
  const air = highpass(source, 1800, 12);
  const light = beam(grid, { ...options, riseSteps: 14, fallSteps: 18, floor: options.floor ?? 0.02 });
  const cutoff = light.map((value) => 500 * 2 ** (value * 4.3));
  const swept = svf(sum(source, gained(air, 6)), "band", cutoff, 1.1);
  return pan(scale(swept, light), passing(grid, 9).map((value) => value * 0.85));
};

export const flatBurst = (lengthSec: number, ceilingDb: number): Stereo => {
  const length = seconds(lengthSec);
  const tones = [30, 42, 49, 50, 54, 62].map((note, index) =>
    unison(SAW, hz(note), length, { voices: 3, cents: 16, seed: "burst" + String(index), spread: 0.7 }),
  );
  const noise = loopTo(normalize(asset("radio/chorus"), 0), length, 0.3);
  const metal = slice(gained(normalize(asset("gong/full"), 0), 4), seconds(0.02), seconds(0.02) + length);
  const mix = sum(...tones.map((tone) => gained(tone, -9)), gained(highpass(noise, 1200, 24), -2), metal);
  const crushed = clip(gained(normalize(mix, 0), 16), { ceilingDb: 0, softness: 0.2, oversample: 8 });
  return gained(fade(normalize(highpass(crushed, 32, 24), 0), 0.0006, 0.002), ceilingDb);
};

export const risingRadio = (grid: Grid, from: number, to: number): Stereo => {
  const start = grid.sample(from);
  const length = grid.sample(to) - start;
  const rate = curve(
    [
      [0, 0.35],
      [length / SR, 2.6, -2.2],
    ],
    length,
  );
  const body = varispeed(loopTo(normalize(asset("radio/chorus"), 0), Math.round(length * 2.2), 0.4), rate);
  const cutoff = curve(
    [
      [0, 400],
      [length / SR, 9000, -2],
    ],
    length,
  );
  const level = curve(
    [
      [0, 0],
      [length / SR, 1, -2.4],
    ],
    length,
  );
  const out = stereo(grid.length);
  const swept = svf(body, "band", cutoff, 0.8);
  mixInto(out, fade(scale(width(normalize(swept, 0), 1.6), level), 0, 0.004), start);
  return out;
};

export const reversedCrash = (grid: Grid, ends: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const swell = memoSwell();
  for (const end of ends) mixInto(out, swell, grid.sample(end.step) - swell.left.length, { gain: db((end.vel - 1) * 18) });
  return out;
};

const memoSwell = memo((): Stereo => {
  const source = sum(normalize(highpass(asset("crash/b"), 500, 24), -2), gained(normalize(highpass(asset("gong/full"), 200, 24), 0), -5));
  const piece = slice(source, 0, seconds(2.4));
  const turned = mapStereo(piece, (channel) => channel.slice().reverse());
  return normalize(scale(turned, curve([[0, 0], [1.6, 0.25], [2.38, 1, -2], [2.4, 0]], seconds(2.4))), 0);
});

export const whistler = (grid: Grid, starts: readonly Hit[], speed = 1.6): Stereo => {
  const source = slice(asset("radio/whistler"), seconds(3.3), seconds(8.2));
  const fallen = fade(varispeed(highpass(lowpass(source, 7000, 24), 900, 24), speed), 0.1, 0.4);
  const bright = normalize(fallen, 0);
  const out = stereo(grid.length);
  for (const hit of starts) mixInto(out, bright, grid.sample(hit.step), { gain: db((hit.vel - 1) * 18) });
  return out;
};

export const drop = (grid: Grid, hits: readonly Hit[]): Stereo => {
  const length = seconds(1.6);
  const frequency = new Float32Array(length).map((_, index) => 28 + 62 * Math.exp(-index / SR / 0.32));
  const tone = scale(sine(frequency, length), curve([[0, 0], [0.004, 1], [0.35, 0.8], [1.6, 0, 3]], length));
  const boom = drive(tone, { shape: "tanh", gainDb: 6 });
  const gong = fade(slice(normalize(asset("gong/full"), -4), 0, length), 0, 0.8);
  const out = stereo(grid.length);
  for (const hit of hits) {
    mixInto(out, boom, grid.sample(hit.step), { gain: 0.6 * hit.vel });
    mixInto(out, highpass(gong, 160, 12), grid.sample(hit.step), { gain: 0.7 * hit.vel });
  }
  return out;
};

export const hall = (audio: Stereo): Stereo => reverb(audio, { decaySec: 4.2, size: 1.7, preDelayMs: 28, dampHz: 5200, lowCutHz: 220, motion: 10 });

export const muffled = (audio: Stereo, cutoff: Float32Array): Stereo => {
  const dull = lowpass(audio, cutoff.map((value) => Math.min(18000, value)), 24);
  const out = stereo(audio.left.length);
  for (let index = 0; index < audio.left.length; index += 1) {
    const open = Math.max(0, Math.min(1, (cutoff[index]! - 12000) / 6000));
    out.left[index] = dull.left[index]! * (1 - open) + audio.left[index]! * open;
    out.right[index] = dull.right[index]! * (1 - open) + audio.right[index]! * open;
  }
  return out;
};

export const phoned = (audio: Stereo): Stereo =>
  drive(sum(svf(audio, "band", 625, 2.2), gained(svf(audio, "band", 1840, 3), 2)), { shape: "tanh", gainDb: 6 });
