import { SR, toMono, type Stereo } from "./core.ts";
import { oversampled } from "./distort.ts";
import { powerSpectrum } from "./fft.ts";
import { svf } from "./filter.ts";

const biquad = (input: Float32Array, b: readonly number[], a: readonly number[]): Float64Array => {
  const out = new Float64Array(input.length);
  const [b0 = 0, b1 = 0, b2 = 0] = b;
  const [, a1 = 0, a2 = 0] = a;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < input.length; index += 1) {
    const x = input[index]!;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = Math.abs(y) < 1e-30 ? 0 : y;
    out[index] = y;
  }
  return out;
};

const weighted = (input: Float32Array): Float64Array => {
  const shelf = biquad(
    input,
    [1.53512485958697, -2.69169618940638, 1.19839281085285],
    [1, -1.69065929318241, 0.73248077421585],
  );
  return biquad(Float32Array.from(shelf), [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
};

export type Loudness = { integrated: number; momentaryMax: number; shortTermMax: number; shortTerm: number[] };

const toLufs = (power: number): number => -0.691 + 10 * Math.log10(Math.max(power, 1e-12));

export const loudness = (audio: Stereo): Loudness => {
  const hop = SR / 10;
  const left = weighted(audio.left);
  const right = weighted(audio.right);
  const cells = new Float64Array(Math.ceil(audio.left.length / hop));
  for (let index = 0; index < left.length; index += 1) {
    cells[Math.floor(index / hop)]! += left[index]! ** 2 + right[index]! ** 2;
  }
  const windowed = (count: number): number[] => {
    const values: number[] = [];
    let total = 0;
    for (let index = 0; index < cells.length; index += 1) {
      total += cells[index]!;
      if (index >= count) total -= cells[index - count]!;
      if (index >= count - 1) values.push(Math.max(0, total) / (count * hop));
    }
    return values;
  };
  const momentary = windowed(4);
  const audible = momentary.filter((power) => toLufs(power) > -70);
  const mean = (values: readonly number[]): number =>
    values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length;
  const threshold = toLufs(mean(audible)) - 10;
  const gated = audible.filter((power) => toLufs(power) > threshold);
  const shortTerm = windowed(30).map(toLufs);
  return {
    integrated: toLufs(mean(gated)),
    momentaryMax: toLufs(momentary.reduce((high, power) => Math.max(high, power), 0)),
    shortTermMax: shortTerm.reduce((high, value) => Math.max(high, value), -120),
    shortTerm,
  };
};

export const truePeak = (audio: Stereo): number => {
  let peak = 0;
  for (const channel of [audio.left, audio.right]) {
    oversampled(channel, 4, (block) => {
      for (let index = 0; index < block.length; index += 1) {
        const level = Math.abs(block[index]!);
        if (level > peak) peak = level;
      }
    });
  }
  return peak;
};

export const BANDS: ReadonlyArray<readonly [name: string, low: number, high: number]> = [
  ["sub", 20, 60],
  ["bass", 60, 120],
  ["lowMid", 120, 300],
  ["mid", 300, 1000],
  ["highMid", 1000, 3000],
  ["presence", 3000, 7000],
  ["air", 7000, 16000],
];

export const bandLevels = (audio: Stereo | Float32Array, from = 0, to?: number): Record<string, number> => {
  const mono = audio instanceof Float32Array;
  const end = to ?? (mono ? audio.length : audio.left.length);
  const size = 16384;
  const channels = mono ? [audio] : [audio.left, audio.right];
  const spectra = channels.map((channel) => powerSpectrum(channel, size, from, end));
  const totals = BANDS.map(([, low, high]) => {
    let power = 0;
    for (const spectrum of spectra) {
      for (let index = Math.ceil((low * size) / SR); index < (high * size) / SR; index += 1) power += spectrum[index]!;
    }
    return power;
  });
  const all = totals.reduce((total, power) => total + power, 1e-20);
  return Object.fromEntries(
    BANDS.map(([name], index) => [name, Number((10 * Math.log10((totals[index]! + 1e-20) / all)).toFixed(1))]),
  );
};

export const strongestHz = (audio: Stereo | Float32Array, lowHz: number, highHz: number, from = 0, to?: number): number => {
  const mono = toMono(audio);
  const size = 65536;
  const spectrum = powerSpectrum(mono, size, from, to ?? mono.length);
  let best = Math.ceil((lowHz * size) / SR);
  for (let index = best; index < (highHz * size) / SR; index += 1) if (spectrum[index]! > spectrum[best]!) best = index;
  const before = Math.log(spectrum[best - 1]! + 1e-30);
  const middle = Math.log(spectrum[best]! + 1e-30);
  const after = Math.log(spectrum[best + 1]! + 1e-30);
  const offset = (0.5 * (before - after)) / (before - 2 * middle + after || 1);
  return ((best + offset) * SR) / size;
};

export const correlation = (audio: Stereo, from = 0, to = audio.left.length): number => {
  let cross = 0;
  let leftPower = 1e-20;
  let rightPower = 1e-20;
  for (let index = from; index < to; index += 1) {
    const left = audio.left[index]!;
    const right = audio.right[index]!;
    cross += left * right;
    leftPower += left * left;
    rightPower += right * right;
  }
  return cross / Math.sqrt(leftPower * rightPower);
};

export const sideBelow = (audio: Stereo, frequency: number, from = 0, to = audio.left.length): number => {
  const low = svf(svf(audio, "low", frequency), "low", frequency);
  let middle = 1e-20;
  let side = 1e-20;
  for (let index = from; index < to; index += 1) {
    middle += (low.left[index]! + low.right[index]!) ** 2;
    side += (low.left[index]! - low.right[index]!) ** 2;
  }
  return 10 * Math.log10(side / middle);
};

export const rmsDb = (audio: Stereo, from = 0, to = audio.left.length): number => {
  let power = 0;
  for (let index = from; index < to; index += 1) power += audio.left[index]! ** 2 + audio.right[index]! ** 2;
  return 10 * Math.log10(power / Math.max(1, 2 * (to - from)) + 1e-20);
};
