import { readFileSync } from "node:fs";
import {
  clamp,
  fade,
  highpass,
  lengthOf,
  lowpass,
  normalize,
  readWav,
  sample,
  SR,
  stereo,
  svf,
  toMono,
  transient,
  trimStart,
  upsample,
  varispeed,
  type Random,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS, SAMPLES } from "./plan.ts";

const FACTS = JSON.parse(readFileSync(ASSETS + "redoubt.json", "utf8")) as {
  sampleRate: number;
  quake: { onsetSample: number };
  scream: { tone: Array<[sec: number, hz: number]> };
};

export const SCREAM_TONE = FACTS.scream.tone;

const seismogram = (file: string): Float32Array => readWav(ASSETS + file).left;

export const quakeAt = (speed: number): Float32Array => {
  const raw = seismogram("quake.wav").slice(FACTS.quake.onsetSample - 6);
  const audio = varispeed(raw, (FACTS.sampleRate * speed) / SR);
  return normalize(fade(audio, 0.002, 0.05), 0);
};

export const screamAt = (file: "scream.wav" | "scream-rdn.wav", speed: number, fromSec: number, toSec: number): Float32Array => {
  const raw = seismogram(file).slice(Math.round(fromSec * FACTS.sampleRate), Math.round(toSec * FACTS.sampleRate));
  return varispeed(raw, (FACTS.sampleRate * speed) / SR);
};

const shaped = (audio: Float32Array, seconds: number, curve: number): Float32Array => {
  const out = new Float32Array(Math.min(audio.length, Math.round(seconds * SR)));
  for (let index = 0; index < out.length; index += 1) out[index] = audio[index]! * (1 - index / out.length) ** curve;
  return out;
};

const blend = (layers: ReadonlyArray<readonly [Float32Array, number]>): Float32Array => {
  const out = new Float32Array(Math.max(...layers.map(([audio]) => audio.length)));
  for (const [audio, gain] of layers) for (let index = 0; index < audio.length; index += 1) out[index]! += audio[index]! * gain;
  return out;
};

export const buildHit = (): Float32Array => {
  const ground = shaped(quakeAt(18.6), 0.3, 1.4);
  const deep = shaped(quakeAt(12.4), 0.24, 1.6);
  const skin = normalize(toMono(trimStart(sample(SAMPLES + "hit/frame-drum.wav"), -30, 0.3)), 0);
  const stone = normalize(toMono(trimStart(sample(SAMPLES + "hit/stone.flac"), -26, 0.2)), 0);
  const drum = highpass(skin, 60, 12);
  const slap = transient(highpass(skin, 700, 12), { attackDb: 6 });
  const body = blend([
    [lowpass(ground, 1500, 12), 0.62],
    [lowpass(deep, 160, 12), 0.42],
    [shaped(drum, 0.22, 1.2), 0.85],
    [shaped(normalize(slap, 0), 0.07, 1.4), 0.42],
    [shaped(normalize(highpass(transient(stone, { attackDb: 5 }), 1300, 12), 0), 0.06, 1.6), 0.4],
  ]);
  return normalize(fade(body, 0.0002, 0.02), 0);
};

export const buildCrack = (): Float32Array => {
  const skin = normalize(toMono(trimStart(sample(SAMPLES + "hit/frame-drum.wav"), -9, 0.3)), 0);
  const stone = normalize(toMono(trimStart(sample(SAMPLES + "hit/stone.flac"), -26, 0.2)), 0);
  const ground = highpass(shaped(quakeAt(18.6), 0.2, 1.4), 220, 24);
  return normalize(
    blend([
      [shaped(normalize(transient(highpass(skin, 320, 12), { attackDb: 7, sustainDb: -3 }), 0), 0.13, 1.3), 1],
      [shaped(normalize(highpass(transient(stone, { attackDb: 6 }), 900, 12), 0), 0.016, 2), 0.85],
      [normalize(ground, 0), 0.4],
    ]),
    0,
  );
};

export type Grain = { levels: readonly Float32Array[] };

export const grainFrom = (audio: Float32Array): Grain => ({
  levels: [0, 1, 2, 3, 4].map((level) => upsample(level === 0 ? audio : lowpass(audio, 21000 / 2 ** level, 48), 2)),
});

export type Pulse = {
  sec: number;
  amp: number;
  speed: number;
  span: number;
  pan?: number;
};

export const scatter = (length: number, pulses: readonly Pulse[], grain: Grain): Stereo => {
  const out = stereo(length);
  for (const pulse of pulses) {
    const level = clamp(Math.ceil(Math.log2(Math.max(1, pulse.speed))), 0, grain.levels.length - 1);
    const table = grain.levels[level]!;
    const step = pulse.speed * 2;
    const start = pulse.sec * SR;
    const first = Math.ceil(start);
    const frames = Math.min(Math.floor((table.length - 4) / step), Math.round(pulse.span * SR));
    const falling = Math.max(1, Math.round(frames * 0.6));
    const angle = (((pulse.pan ?? 0) + 1) * Math.PI) / 4;
    const left = pulse.amp * Math.cos(angle) * Math.SQRT2;
    const right = pulse.amp * Math.sin(angle) * Math.SQRT2;
    for (let index = 0; index < frames; index += 1) {
      const at = first + index;
      if (at < 0) continue;
      if (at >= length) break;
      const position = (at - start) * step;
      const whole = Math.floor(position);
      const part = position - whole;
      const a = whole > 0 ? table[whole - 1]! : 0;
      const b = table[whole]!;
      const c = table[whole + 1]!;
      const d = table[whole + 2]!;
      const value =
        b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
      const left0 = frames - index;
      const window = left0 < falling ? 0.5 - 0.5 * Math.cos((Math.PI * left0) / falling) : 1;
      out.left[at]! += value * window * left;
      out.right[at]! += value * window * right;
    }
  }
  return out;
};

export const pulseTimes = (rate: Float32Array, fromSec: number, phase = 0): number[] => {
  const times: number[] = [];
  let turned = phase === 0 ? 1 : phase;
  for (let index = 0; index < rate.length; index += 1) {
    if (turned >= 1) {
      const over = (turned - 1) / Math.max(1e-9, rate[Math.max(0, index - 1)]! / SR);
      times.push(fromSec + (index - (index === 0 ? 0 : Math.min(1, over))) / SR);
      turned -= 1;
    }
    turned += rate[index]! / SR;
  }
  return times;
};

export type PulseVoice = {
  detuneCents?: number;
  pan?: number;
  level?: number;
  phase?: number;
};

export const train = (
  rate: Float32Array,
  grain: Grain,
  options: {
    speed: number | Float32Array;
    periods: number;
    alternate?: number;
    jitter?: number;
    longest?: number;
    level?: Float32Array;
    voices?: readonly PulseVoice[];
    random: Random;
  },
): Stereo => {
  const pulses: Pulse[] = [];
  for (const voice of options.voices ?? [{}]) {
    const ratio = 2 ** ((voice.detuneCents ?? 0) / 1200);
    const own = ratio === 1 ? rate : rate.map((value) => value * ratio);
    pulseTimes(own, 0, voice.phase ?? 0).forEach((sec, index) => {
      const at = Math.min(rate.length - 1, Math.max(0, Math.round(sec * SR)));
      const hertz = Math.max(0.5, own[at]!);
      const speed = typeof options.speed === "number" ? options.speed : options.speed[at]!;
      const uneven = index % 2 === 0 ? 1 : 1 - (options.alternate ?? 0);
      pulses.push({
        sec: sec + ((options.jitter ?? 0) * options.random.gauss()) / hertz,
        amp: (voice.level ?? 1) * uneven * (options.level?.[at] ?? 1),
        speed,
        span: Math.min(options.longest ?? 1, options.periods / hertz),
        pan: voice.pan ?? 0,
      });
    });
  }
  return scatter(rate.length, pulses, grain);
};

export const formant = (source: Stereo, hertz: Float32Array, q: number, gain: number): Stereo => {
  const band = svf(source, "band", hertz, q);
  const out = stereo(lengthOf(source));
  for (let index = 0; index < out.left.length; index += 1) {
    out.left[index] = source.left[index]! + band.left[index]! * gain;
    out.right[index] = source.right[index]! + band.right[index]! * gain;
  }
  return out;
};
