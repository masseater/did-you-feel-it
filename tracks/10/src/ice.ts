import {
  bend,
  convolveStereo,
  eq,
  fade,
  highpass,
  hz,
  layer,
  mapStereo,
  mixInto,
  normalize,
  scale,
  seconds,
  settled,
  sine,
  slice,
  SR,
  stereo,
  toMono,
  varispeed,
  type Stereo,
} from "../../../common/src/index.ts";
import { raw, struck } from "./assets.ts";

const STRETCH = 6.5;

export const steady = (midi: number, sec: number, depth: number): Float32Array => settled(hz(midi), seconds(sec), { depth, delaySec: 0.11 });

export const chirp = (frequency: Float32Array, decaySec: number, landingSec = 0.055): Stereo => {
  const { length } = frequency;
  const falling = frequency.map((value, index) => {
    const place = index / SR / landingSec;
    return value * (1 + (STRETCH * Math.max(0, 1 - place) ** 2) / (1 + 5 * place) ** 2);
  });
  const rate = (partial: number): Float32Array => falling.map((value) => value / partial);
  const ring = (ratio: number, share: number): Float32Array =>
    scale(
      sine(bend(falling, 12 * Math.log2(ratio)), length),
      Float32Array.from({ length }, (_, index) => Math.min(1, index / 60) * 10 ** ((-3 * index) / (decaySec * share * SR))),
    );
  const wave = layer({ audio: ring(1, 1), gainDb: 0 }, { audio: ring(2, 0.5), gainDb: -13 }, { audio: ring(2.76, 0.3), gainDb: -17 });
  const bell = mapStereo(struck("brakeSusp"), (channel) => varispeed(channel, rate(635.7)));
  const glass = mapStereo(struck("pole1", { skipSec: 0.15 }), (channel) => varispeed(channel, rate(1626)));
  const lake = eq(normalize(slice(raw("ping1"), seconds(0.012), seconds(0.11))), [
    { kind: "lowCut", hz: 620, slope: 24 },
    { kind: "highShelf", hz: 2500, db: 4 },
  ]);
  const joined = layer(
    { audio: normalize(wave), gainDb: -2 },
    { audio: normalize(highpass(bell, 420, 12)), gainDb: -2 },
    { audio: normalize(highpass(glass, 700, 12)), gainDb: -11 },
    { audio: normalize(fade(lake, 0, 0.06)), gainDb: -8 },
  );
  return normalize(fade(slice(joined, 0, length), 0.0003, Math.min(0.6, (length / SR) * 0.5)), -1);
};

let plate: Stereo | undefined;
export const throughLake = (audio: Stereo): Stereo => {
  plate ??= (() => {
    const far = fade(highpass(slice(raw("pingFar"), 0, seconds(2.6)), 190, 12), 0.002, 1.6);
    let power = 0;
    for (let index = 0; index < far.left.length; index += 1) power += far.left[index]! ** 2 + far.right[index]! ** 2;
    return scale(far, 1 / Math.sqrt(power / 2));
  })();
  return convolveStereo(audio, plate);
};

const icebergPitch = (): { at: Float64Array; hop: number; low: Float32Array } => {
  const source = toMono(raw("iceberg"));
  const step = 48;
  const rate = SR / step;
  const low = new Float32Array(Math.floor(source.length / step));
  for (let index = 0; index < low.length; index += 1) {
    let total = 0;
    for (let inner = 0; inner < step; inner += 1) total += source[index * step + inner]!;
    low[index] = total / step;
  }
  const hop = 100;
  const window = 400;
  const at = new Float64Array(Math.floor((low.length - window) / hop));
  for (let frame = 0; frame < at.length; frame += 1) {
    let best = 0;
    let score = -Infinity;
    const values: number[] = [];
    for (let lag = Math.floor(rate / 56); lag <= Math.ceil(rate / 26); lag += 1) {
      let cross = 0;
      let first = 1e-12;
      let second = 1e-12;
      for (let index = 0; index < window - lag; index += 1) {
        const one = low[frame * hop + index]!;
        const two = low[frame * hop + index + lag]!;
        cross += one * two;
        first += one * one;
        second += two * two;
      }
      const value = cross / Math.sqrt(first * second);
      values[lag] = value;
      if (value > score) {
        score = value;
        best = lag;
      }
    }
    const before = values[best - 1] ?? score;
    const after = values[best + 1] ?? score;
    const shift = (0.5 * (before - after)) / (before - 2 * score + after || 1);
    at[frame] = rate / (best + Math.max(-0.5, Math.min(0.5, shift)));
  }
  return { at, hop: hop / rate, low };
};

let pitch: ReturnType<typeof icebergPitch> | undefined;

const PURE = [47, 62, 78, 96, 110] as const;

export const iceberg = (midi: number, sec: number): Stereo => {
  pitch ??= icebergPitch();
  const { at, hop } = pitch;
  const smooth = at.map((_, index) => {
    const near = Array.from(at.subarray(Math.max(0, index - 4), index + 5)).toSorted((one, two) => one - two);
    return near[Math.floor(near.length / 2)]!;
  });
  const source = toMono(raw("iceberg"));
  const speed = hz(midi) / 38;
  const piece = Math.min(sec, 14 / speed + 1.2);
  const overlap = Math.min(1.2, piece / 3);
  const out = stereo(seconds(sec));
  let place = 0;
  for (let start = 0; start < sec - overlap; start += piece - overlap) {
    const fromSec = PURE[place % PURE.length]!;
    const length = seconds(Math.min(piece, sec - start));
    const rate = new Float32Array(length);
    let position = fromSec;
    for (let index = 0; index < length; index += 1) {
      const cell = Math.max(0, Math.min(smooth.length - 2, (position - 0.2) / hop));
      const whole = Math.floor(cell);
      rate[index] = hz(midi) / (smooth[whole]! + (smooth[whole + 1]! - smooth[whole]!) * (cell - whole));
      position += rate[index]! / SR;
    }
    const voice = fade(varispeed(source.slice(seconds(fromSec), seconds(position) + 64), rate), start === 0 ? 0.01 : overlap, overlap);
    mixInto(out, normalize(voice), seconds(start), { pan: place % 2 === 0 ? -0.2 : 0.2 });
    place += 1;
  }
  return normalize(out, -1);
};
