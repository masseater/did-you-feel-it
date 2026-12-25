import { hz, random, SR, stereo, type Random, type Signal, type Stereo } from "./core.ts";
import { fft } from "./fft.ts";

const SIZE = 2048;
const MASK = SIZE - 1;
const LEVELS = 11;

export type Wavetable = { frames: ReadonlyArray<readonly Float32Array[]> };

const bandlimit = (cycle: ArrayLike<number>): Float32Array[] => {
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < SIZE; index += 1) real[index] = cycle[Math.floor((index * cycle.length) / SIZE)]!;
  fft(real, imaginary);
  real[0] = 0;
  imaginary[0] = 0;
  return Array.from({ length: LEVELS }, (_, level) => {
    const harmonics = Math.max(1, 1023 >> level);
    const levelReal = new Float64Array(SIZE);
    const levelImaginary = new Float64Array(SIZE);
    for (let harmonic = 1; harmonic <= harmonics; harmonic += 1) {
      const taper = harmonic > harmonics * 0.85 ? Math.cos(((harmonic / harmonics - 0.85) / 0.15) * (Math.PI / 2)) ** 2 : 1;
      levelReal[harmonic] = real[harmonic]! * taper;
      levelImaginary[harmonic] = imaginary[harmonic]! * taper;
      levelReal[SIZE - harmonic] = real[SIZE - harmonic]! * taper;
      levelImaginary[SIZE - harmonic] = imaginary[SIZE - harmonic]! * taper;
    }
    fft(levelReal, levelImaginary, true);
    return Float32Array.from(levelReal);
  });
};

export const tableFrom = (...cycles: ReadonlyArray<ArrayLike<number> | ((phase: number) => number)>): Wavetable => ({
  frames: cycles.map((cycle) =>
    bandlimit(
      typeof cycle === "function" ? Float64Array.from({ length: SIZE }, (_, index) => cycle(index / SIZE)) : cycle,
    ),
  ),
});

export const tableFromHarmonics = (
  ...frames: ReadonlyArray<(harmonic: number) => number | readonly [amplitude: number, phase: number]>
): Wavetable => ({
  frames: frames.map((amplitudeOf) => {
    const cycle = new Float64Array(SIZE);
    for (let harmonic = 1; harmonic < 512; harmonic += 1) {
      const value = amplitudeOf(harmonic);
      const [amplitude, phase] = typeof value === "number" ? [value, 0] : value;
      if (amplitude === 0) continue;
      for (let index = 0; index < SIZE; index += 1) {
        cycle[index]! += amplitude * Math.sin(2 * Math.PI * ((harmonic * index) / SIZE + phase));
      }
    }
    return bandlimit(cycle);
  }),
});

export const SAW = tableFromHarmonics((harmonic) => (2 / Math.PI) * ((harmonic % 2 === 0 ? -1 : 1) / harmonic));
export const SQUARE = tableFromHarmonics((harmonic) => (harmonic % 2 === 1 ? 4 / (Math.PI * harmonic) : 0));
export const TRIANGLE = tableFromHarmonics((harmonic) =>
  harmonic % 2 === 1 ? ((8 / Math.PI ** 2) * (harmonic % 4 === 1 ? 1 : -1)) / harmonic ** 2 : 0,
);

export const oscillate = (
  table: Wavetable,
  frequency: Signal,
  length: number,
  options: { phase?: number; position?: Signal; phaseMod?: Float32Array } = {},
): Float32Array => {
  const out = new Float32Array(length);
  const { frames } = table;
  const { position, phaseMod } = options;
  let phase = options.phase ?? 0;
  let level = 0;
  let blend = 0;
  let current = typeof frequency === "number" ? frequency : (frequency[0] ?? 100);
  for (let index = 0; index < length; index += 1) {
    if (typeof frequency !== "number") current = frequency[index]!;
    if (index % 64 === 0) {
      const wanted = Math.max(0, Math.log2((Math.max(1, current) * 1023 * 2) / (SR * 0.98)));
      level = Math.min(LEVELS - 2, Math.floor(wanted));
      blend = Math.min(1, wanted - level);
    }
    const turned = phaseMod === undefined ? phase : phase + phaseMod[index]!;
    const point = (turned - Math.floor(turned)) * SIZE;
    const whole = point | 0;
    const part = point - whole;
    const next = (whole + 1) & MASK;
    const read = (frame: readonly Float32Array[]): number => {
      const sharp = frame[level]!;
      const dull = frame[level + 1]!;
      const first = sharp[whole & MASK]! + (sharp[next]! - sharp[whole & MASK]!) * part;
      const second = dull[whole & MASK]! + (dull[next]! - dull[whole & MASK]!) * part;
      return first + (second - first) * blend;
    };
    if (frames.length === 1 || position === undefined) {
      out[index] = read(frames[0]!);
    } else {
      const place = Math.max(0, Math.min(1, typeof position === "number" ? position : position[index]!)) * (frames.length - 1);
      const lower = Math.min(frames.length - 2, Math.floor(place));
      const mix = place - lower;
      out[index] = read(frames[lower]!) * (1 - mix) + read(frames[lower + 1]!) * mix;
    }
    phase += current / SR;
    if (phase >= 1) phase -= Math.floor(phase);
  }
  return out;
};

export const sine = (
  frequency: Signal,
  length: number,
  options: { phase?: number; phaseMod?: Float32Array } = {},
): Float32Array => {
  const out = new Float32Array(length);
  let phase = options.phase ?? 0;
  const { phaseMod } = options;
  for (let index = 0; index < length; index += 1) {
    out[index] = Math.sin(2 * Math.PI * (phaseMod === undefined ? phase : phase + phaseMod[index]!));
    phase += (typeof frequency === "number" ? frequency : frequency[index]!) / SR;
    if (phase >= 1) phase -= Math.floor(phase);
  }
  return out;
};

export const bend = (frequency: Signal, semitones: number): Signal => {
  const ratio = 2 ** (semitones / 12);
  if (typeof frequency === "number") return frequency * ratio;
  const out = new Float32Array(frequency.length);
  for (let index = 0; index < out.length; index += 1) out[index] = frequency[index]! * ratio;
  return out;
};

export const unison = (
  table: Wavetable,
  frequency: Signal,
  length: number,
  options: { voices: number; cents: number; spread?: number; seed?: string; position?: Signal; center?: number },
): Stereo => {
  const out = stereo(length);
  const source = random(options.seed ?? "unison");
  const spread = options.spread ?? 1;
  const level = 1 / Math.sqrt(options.voices);
  for (let voice = 0; voice < options.voices; voice += 1) {
    const place = options.voices === 1 ? 0 : (voice / (options.voices - 1)) * 2 - 1;
    const curved = Math.sign(place) * Math.abs(place) ** 1.3;
    const audio = oscillate(table, bend(frequency, (curved * options.cents) / 100), length, {
      phase: source.next(),
      ...(options.position === undefined ? {} : { position: options.position }),
    });
    const pan = (voice % 2 === 0 ? 1 : -1) * Math.abs(place) * spread;
    const center = Math.abs(place) < 0.2 ? (options.center ?? 1) : 1;
    const angle = ((pan + 1) * Math.PI) / 4;
    const left = Math.cos(angle) * Math.SQRT2 * level * center;
    const right = Math.sin(angle) * Math.SQRT2 * level * center;
    for (let index = 0; index < length; index += 1) {
      out.left[index]! += audio[index]! * left;
      out.right[index]! += audio[index]! * right;
    }
  }
  return out;
};

export const noise = (length: number, source: Random, color: "white" | "pink" | "brown" = "white"): Float32Array => {
  const out = new Float32Array(length);
  const state = new Float64Array(7);
  let brown = 0;
  for (let index = 0; index < length; index += 1) {
    const white = source.next() * 2 - 1;
    if (color === "white") {
      out[index] = white;
    } else if (color === "brown") {
      brown = brown * 0.998 + white * 0.063;
      out[index] = brown;
    } else {
      state[0] = 0.99886 * state[0]! + white * 0.0555179;
      state[1] = 0.99332 * state[1]! + white * 0.0750759;
      state[2] = 0.969 * state[2]! + white * 0.153852;
      state[3] = 0.8665 * state[3]! + white * 0.3104856;
      state[4] = 0.55 * state[4]! + white * 0.5329522;
      state[5] = -0.7616 * state[5]! - white * 0.016898;
      out[index] =
        0.11 * (state[0]! + state[1]! + state[2]! + state[3]! + state[4]! + state[5]! + state[6]! + white * 0.5362);
      state[6] = white * 0.115926;
    }
  }
  return out;
};

export const pitchCurve = (
  notes: ReadonlyArray<{ step: number; midi: number; glide?: boolean }>,
  grid: { sample: (step: number) => number },
  from: number,
  length: number,
  glideMs = 60,
): Float32Array => {
  const out = new Float32Array(length);
  const first = notes[0];
  let previous = first === undefined ? 60 : first.midi;
  notes.forEach((note, index) => {
    const start = Math.max(0, grid.sample(note.step) - from);
    const next = notes[index + 1];
    const end = next === undefined ? length : Math.max(0, Math.min(length, grid.sample(next.step) - from));
    const slide = note.glide === true ? Math.max(1, Math.round((glideMs / 1000) * SR)) : 1;
    for (let position = start; position < end; position += 1) {
      const amount = Math.min(1, (position - start) / slide);
      const eased = amount * amount * (3 - 2 * amount);
      out[position] = hz(previous + (note.midi - previous) * eased);
    }
    if (index === 0) out.fill(hz(note.midi), 0, start);
    previous = note.midi;
  });
  return out;
};
