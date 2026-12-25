import { hz, SR, type Stereo } from "./core.ts";
import { fft, hann } from "./fft.ts";
import { LOOSEN } from "./hand.ts";
import type { Grid, Note } from "./score.ts";

const SIZE = 2048;
const HOP = 480;
const BANDS = 24;

const toDecibel = (power: number): number => 10 * Math.log10(power + 1e-14);

const middle = (values: readonly number[]): number => values.toSorted((first, second) => first - second)[Math.floor(values.length / 2)] ?? 0;

const frames = (channels: readonly Float32Array[], from: number, to: number): Float64Array[] => {
  const window = hann(SIZE);
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  const out: Float64Array[] = [];
  for (let center = from; center < to; center += HOP) {
    for (let index = 0; index < SIZE; index += 1) {
      const place = center - SIZE / 2 + index;
      real[index] = channels.reduce((total, channel) => total + (channel[place] ?? 0), 0) * (window[index]! / channels.length);
      imaginary[index] = 0;
    }
    fft(real, imaginary);
    out.push(Float64Array.from({ length: SIZE / 2 }, (_, bin) => real[bin]! ** 2 + imaginary[bin]! ** 2));
  }
  return out;
};

const attacks = (spectra: readonly Float64Array[]): number[] => {
  const edges = Array.from({ length: BANDS + 1 }, (_, index) => Math.round((150 * 60 ** (index / BANDS) * SIZE) / SR));
  const levels = spectra.map((spectrum) =>
    edges.slice(1).map((high, band) => {
      let total = 0;
      for (let bin = edges[band]!; bin < Math.max(high, edges[band]! + 1); bin += 1) total += spectrum[bin]!;
      return Math.log10(total + 1e-6);
    }),
  );
  return levels.map((level, index) =>
    index < 2 ? 0 : level.reduce((total, value, band) => total + Math.max(0, value - levels[index - 2]![band]!), 0),
  );
};

export const fillHeard = (master: Stereo, grid: Grid, step: number, unit: number): { hits: number; clear: number } => {
  const places = LOOSEN.map((place) => grid.sec(step + place * unit));
  const from = places[0]! - 0.05;
  const to = places[5]! + Math.min(4 * unit * (grid.sec(1) - grid.sec(0)), 0.35);
  const flux = attacks(frames([master.left, master.right], Math.round(from * SR), Math.round(to * SR)));
  const hits = places.map((place) => {
    const center = Math.round(((place - from) * SR) / HOP);
    return Math.max(0, ...flux.slice(Math.max(0, center - 2), center + 6));
  });
  const others = flux.filter((value, index) => {
    const sec = from + (index * HOP) / SR;
    const near = places.some((place) => sec > place - 0.035 && sec < place + 0.065);
    return !near && value >= (flux[index - 1] ?? 0) && value > (flux[index + 1] ?? 0);
  });
  const rival = Math.max(0.001, ...others);
  const crowded = (place: number): boolean => place === 1 || place === 2;
  return {
    hits: hits.filter((hit, place) => hit > rival * (crowded(place) ? 0.4 : 1)).length,
    clear: middle(hits.filter((_, place) => !crowded(place))) / rival,
  };
};

const upper = (master: Stereo, from: number, to: number): number => {
  const spectra = [master.left, master.right].flatMap((channel) => frames([channel], Math.round(from), Math.max(Math.round(from) + 1, Math.round(to))));
  const low = Math.ceil((1200 * SIZE) / SR);
  const high = Math.floor((9000 * SIZE) / SR);
  const total = spectra.reduce((sum, spectrum) => sum + spectrum.subarray(low, high).reduce((part, value) => part + value, 0), 0);
  return toDecibel(total / Math.max(1, spectra.length));
};

export const needleHeard = (master: Stereo, grid: Grid, drop: number): number =>
  upper(master, grid.sample(drop + 2.4), grid.sample(drop + 3.8)) - upper(master, grid.sample(drop + 16), grid.sample(drop + 48));

export const pitchHeard = (master: Stereo, grid: Grid, note: Note): number => {
  const size = 16384;
  const start = grid.sample(note.step) + Math.round(0.01 * SR);
  const length = Math.round(Math.min(0.35, Math.max(0.09, grid.sec(note.step + note.len) - grid.sec(note.step))) * SR);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  for (let index = 0; index < length; index += 1) {
    const value = ((master.left[start + index] ?? 0) + (master.right[start + index] ?? 0)) / 2;
    real[index] = value * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / length));
  }
  fft(real, imaginary);
  const around = (center: number): number => {
    const low = Math.floor((center * 2 ** (-0.35 / 12) * size) / SR);
    const high = Math.ceil((center * 2 ** (0.35 / 12) * size) / SR);
    let total = 0;
    for (let bin = low; bin <= high; bin += 1) total += real[bin]! ** 2 + imaginary[bin]! ** 2;
    return total / (high - low + 1);
  };
  const partials = [1, 2, 3, 4, 5].map((partial) => hz(note.midi) * partial).filter((frequency) => frequency < 7000);
  const aside = 2 ** (1.5 / 12);
  const on = partials.reduce((total, frequency) => total + around(frequency), 0);
  const off = partials.reduce((total, frequency) => total + (around(frequency * aside) + around(frequency / aside)) / 2, 0);
  return toDecibel(on) - toDecibel(off);
};
