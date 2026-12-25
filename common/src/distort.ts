import { db, lerp, type Signal, type Stereo } from "./core.ts";
import { each } from "./filter.ts";

type Audio = Float32Array | Stereo;
export type Oversample = 1 | 2 | 4 | 8;

const bessel = (value: number): number => {
  let total = 1;
  let term = 1;
  for (let index = 1; index < 24; index += 1) {
    term *= (value / (2 * index)) ** 2;
    total += term;
  }
  return total;
};

const halfband = (pairs: number, beta: number): Float64Array => {
  const reach = pairs * 2;
  const taps = Float64Array.from({ length: pairs }, (_, index) => {
    const distance = index * 2 + 1;
    const ideal = Math.sin((Math.PI * distance) / 2) / (Math.PI * distance);
    return ideal * (bessel(beta * Math.sqrt(1 - (distance / reach) ** 2)) / bessel(beta));
  });
  const total = taps.reduce((sum, tap) => sum + tap, 0) * 2;
  return taps.map((tap) => (tap * 0.5) / total);
};

const STAGES = [halfband(16, 7.5), halfband(6, 7), halfband(4, 7)] as const;

const up = (input: Float32Array, taps: Float64Array): Float32Array => {
  const out = new Float32Array(input.length * 2);
  const count = taps.length;
  const last = input.length - 1;
  for (let index = 0; index < input.length; index += 1) {
    out[index * 2] = input[index]!;
    let value = 0;
    if (index >= count && index + count < last) {
      for (let tap = 0; tap < count; tap += 1) value += taps[tap]! * (input[index - tap]! + input[index + 1 + tap]!);
    } else {
      for (let tap = 0; tap < count; tap += 1) {
        value += taps[tap]! * ((input[index - tap] ?? 0) + (input[index + 1 + tap] ?? 0));
      }
    }
    out[index * 2 + 1] = value * 2;
  }
  return out;
};

const down = (input: Float32Array, taps: Float64Array): Float32Array => {
  const out = new Float32Array(input.length / 2);
  const count = taps.length;
  for (let index = 0; index < out.length; index += 1) {
    const center = index * 2;
    let value = 0.5 * input[center]!;
    if (center >= count * 2 && center + count * 2 < input.length) {
      for (let tap = 0; tap < count; tap += 1) {
        const distance = tap * 2 + 1;
        value += taps[tap]! * (input[center - distance]! + input[center + distance]!);
      }
    } else {
      for (let tap = 0; tap < count; tap += 1) {
        const distance = tap * 2 + 1;
        value += taps[tap]! * ((input[center - distance] ?? 0) + (input[center + distance] ?? 0));
      }
    }
    out[index] = value;
  }
  return out;
};

const stagesOf = (factor: Oversample): readonly Float64Array[] => STAGES.slice(0, Math.log2(factor));

export const upsample = (input: Float32Array, factor: Oversample): Float32Array =>
  stagesOf(factor).reduce((audio, taps) => up(audio, taps), input);

const BLOCK = 8192;
const MARGIN = 64;

export const oversampled = (
  input: Float32Array,
  factor: Oversample,
  shape: (block: Float32Array, firstIndex: number) => void,
): Float32Array => {
  const out = new Float32Array(input.length);
  if (factor === 1) {
    out.set(input);
    shape(out, 0);
    return out;
  }
  const stages = stagesOf(factor);
  const padded = new Float32Array(BLOCK + MARGIN * 2);
  for (let start = 0; start < input.length; start += BLOCK) {
    padded.fill(0);
    const from = Math.max(0, start - MARGIN);
    padded.set(input.subarray(from, Math.min(input.length, start + BLOCK + MARGIN)), from - (start - MARGIN));
    let block: Float32Array = padded;
    for (const taps of stages) block = up(block, taps);
    shape(block, (start - MARGIN) * factor);
    for (let index = stages.length - 1; index >= 0; index -= 1) block = down(block, stages[index]!);
    out.set(block.subarray(MARGIN, MARGIN + Math.min(BLOCK, input.length - start)), start);
  }
  return out;
};

export type Shape = "tanh" | "soft" | "hard" | "fold" | "sine" | "tube" | "diode" | "rectify";

const SHAPES: Record<Shape, (value: number) => number> = {
  tanh: (value) => {
    if (value > 3) return 1;
    if (value < -3) return -1;
    const square = value * value;
    return (value * (27 + square)) / (27 + 9 * square);
  },
  soft: (value) => {
    if (value > 1.5) return 1;
    if (value < -1.5) return -1;
    return value - (4 / 27) * value * value * value;
  },
  hard: (value) => (value > 1 ? 1 : value < -1 ? -1 : value),
  fold: (value) => {
    const phase = (value + 1) / 4 - Math.floor((value + 1) / 4);
    return phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4;
  },
  sine: (value) => Math.sin(value * (Math.PI / 2)),
  tube: (value) => (value >= 0 ? 1 - Math.exp(-value) : -(1 - Math.exp(value * 0.7)) / 0.7 / 1.25),
  diode: (value) => (value > 0 ? value / (1 + value) : (0.35 * value) / (1 - value)),
  rectify: (value) => Math.abs(value) * 2 - 1,
};

export type DriveOptions = {
  shape?: Shape;
  gainDb: Signal;
  bias?: number;
  mix?: Signal;
  trimDb?: number;
  oversample?: Oversample;
};

export const drive = <T extends Audio>(source: T, options: DriveOptions): T => {
  const curve = SHAPES[options.shape ?? "tanh"];
  const factor = options.oversample ?? 4;
  const bias = options.bias ?? 0;
  const trim = db(options.trimDb ?? 0);
  const { gainDb, mix } = options;
  const constant = typeof gainDb === "number" ? db(gainDb) : 0;
  return each(source, (channel) => {
    const wet = oversampled(channel, factor, (block, firstIndex) => {
      for (let index = 0; index < block.length; index += 1) {
        const position = Math.max(0, Math.min(channel.length - 1, Math.floor((firstIndex + index) / factor)));
        const gain = typeof gainDb === "number" ? constant : db(gainDb[position]!);
        block[index] = (curve(block[index]! * gain + bias) - curve(bias)) * trim;
      }
    });
    if (mix === undefined || mix === 1) return wet;
    for (let index = 0; index < wet.length; index += 1) {
      wet[index] = lerp(channel[index]!, wet[index]!, typeof mix === "number" ? mix : mix[index]!);
    }
    return wet;
  });
};

export const crush = <T extends Audio>(source: T, options: { bits?: number; rateHz?: Signal; mix?: number }): T =>
  each(source, (channel) => {
    const out = new Float32Array(channel.length);
    const levels = 2 ** ((options.bits ?? 16) - 1);
    const mix = options.mix ?? 1;
    let phase = 1;
    let held = 0;
    for (let index = 0; index < channel.length; index += 1) {
      const rate = options.rateHz === undefined ? 48000 : typeof options.rateHz === "number" ? options.rateHz : options.rateHz[index]!;
      phase += rate / 48000;
      if (phase >= 1) {
        phase -= Math.floor(phase);
        held = Math.round(channel[index]! * levels) / levels;
      }
      out[index] = lerp(channel[index]!, held, mix);
    }
    return out;
  });
