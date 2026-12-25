import { db, lengthOf, SR, stereo, type Stereo } from "./core.ts";
import { oversampled, type Oversample } from "./distort.ts";
import { each, svf } from "./filter.ts";
import type { Grid } from "./score.ts";

type Audio = Float32Array | Stereo;

const channelsOf = (source: Audio): readonly Float32Array[] =>
  source instanceof Float32Array ? [source] : [source.left, source.right];

const coefficient = (ms: number): number => (ms <= 0 ? 0 : Math.exp(-1 / ((ms / 1000) * SR)));

export const linkedPeak = (source: Audio): Float32Array => {
  const channels = channelsOf(source);
  const out = new Float32Array(lengthOf(source));
  for (const channel of channels) {
    for (let index = 0; index < out.length; index += 1) {
      const level = Math.abs(channel[index]!);
      if (level > out[index]!) out[index] = level;
    }
  }
  return out;
};

export const follow = (level: Float32Array, attackMs: number, releaseMs: number): Float32Array => {
  const attack = coefficient(attackMs);
  const release = coefficient(releaseMs);
  const out = new Float32Array(level.length);
  let state = 0;
  for (let index = 0; index < level.length; index += 1) {
    const value = level[index]!;
    const amount = value > state ? attack : release;
    state = value + amount * (state - value);
    if (state < 1e-20) state = 0;
    out[index] = state;
  }
  return out;
};

const applyGain = <T extends Audio>(source: T, gain: Float32Array): T =>
  each(source, (channel) => {
    const out = new Float32Array(channel.length);
    for (let index = 0; index < out.length; index += 1) out[index] = channel[index]! * gain[index]!;
    return out;
  });

export type CompressOptions = {
  thresholdDb: number;
  ratio: number;
  attackMs?: number;
  releaseMs?: number;
  kneeDb?: number;
  makeupDb?: number;
  mix?: number;
  key?: Audio;
};

export const compress = <T extends Audio>(source: T, options: CompressOptions): T => {
  const knee = options.kneeDb ?? 6;
  const slope = 1 - 1 / options.ratio;
  const makeup = db(options.makeupDb ?? 0);
  const mix = options.mix ?? 1;
  const level = follow(linkedPeak(options.key ?? source), options.attackMs ?? 10, options.releaseMs ?? 120);
  const gain = new Float32Array(level.length);
  for (let index = 0; index < level.length; index += 1) {
    const over = 20 * Math.log10(level[index]! + 1e-9) - options.thresholdDb;
    const reduction =
      over <= -knee / 2 ? 0 : over >= knee / 2 ? over * slope : (slope * (over + knee / 2) ** 2) / (2 * knee);
    gain[index] = 1 - mix + mix * db(-reduction) * makeup;
  }
  return applyGain(source, gain);
};

export const gate = <T extends Audio>(
  source: T,
  options: { thresholdDb: number; attackMs?: number; releaseMs?: number; floorDb?: number },
): T => {
  const floor = db(options.floorDb ?? -60);
  const threshold = db(options.thresholdDb);
  const level = follow(linkedPeak(source), 0.1, 20);
  const target = new Float32Array(level.length);
  for (let index = 0; index < level.length; index += 1) target[index] = level[index]! >= threshold ? 1 : floor;
  return applyGain(source, follow(target, options.attackMs ?? 0.5, options.releaseMs ?? 60));
};

export const transient = <T extends Audio>(source: T, options: { attackDb?: number; sustainDb?: number }): T => {
  const level = linkedPeak(source);
  const quick = follow(level, 0.5, 60);
  const slow = follow(level, 18, 60);
  const tail = follow(level, 0.5, 500);
  const attackDb = options.attackDb ?? 0;
  const sustainDb = options.sustainDb ?? 0;
  const gain = new Float32Array(level.length);
  for (let index = 0; index < level.length; index += 1) {
    const fast = quick[index]! + 1e-6;
    const rise = Math.max(0, 1 - (slow[index]! + 1e-6) / fast);
    const fall = Math.max(0, 1 - fast / (tail[index]! + 1e-6));
    gain[index] = db(attackDb * rise + sustainDb * fall);
  }
  return applyGain(source, follow(gain, 0.2, 5));
};

export const clip = <T extends Audio>(
  source: T,
  options: { ceilingDb: number; softness?: number; oversample?: Oversample },
): T => {
  const ceiling = db(options.ceilingDb);
  const softness = Math.min(0.99, Math.max(0, options.softness ?? 0.3));
  const start = 1 - softness;
  return each(source, (channel) =>
    oversampled(channel, options.oversample ?? 4, (block) => {
      for (let index = 0; index < block.length; index += 1) {
        const value = block[index]! / ceiling;
        const size = Math.abs(value);
        if (size <= start) continue;
        const over = (size - start) / Math.max(softness, 1e-6);
        const shaped = softness === 0 ? 1 : over >= 2 ? 1 : start + softness * (over - (over * over) / 4);
        block[index] = Math.sign(value) * shaped * ceiling;
      }
    }),
  );
};

const slidingMinimum = (values: Float32Array, reach: number): Float32Array => {
  const out = new Float32Array(values.length);
  const queue = new Int32Array(values.length + 1);
  let head = 0;
  let tail = 0;
  for (let index = 0; index < values.length + reach; index += 1) {
    if (index < values.length) {
      while (tail > head && values[queue[tail - 1]!]! >= values[index]!) tail -= 1;
      queue[tail] = index;
      tail += 1;
    }
    const center = index - reach;
    if (center >= 0) {
      while (queue[head]! < center - reach) head += 1;
      out[center] = values[queue[head]!]!;
    }
  }
  return out;
};

const boxcar = (values: Float32Array, reach: number): Float32Array => {
  const out = new Float32Array(values.length);
  const size = reach * 2 + 1;
  let total = 0;
  for (let index = -reach; index <= reach; index += 1) {
    total += values[Math.max(0, Math.min(values.length - 1, index))]!;
  }
  for (let index = 0; index < values.length; index += 1) {
    out[index] = total / size;
    total += values[Math.min(values.length - 1, index + reach + 1)]! - values[Math.max(0, index - reach)]!;
  }
  return out;
};

export const limit = <T extends Audio>(
  source: T,
  options: { ceilingDb: number; lookaheadMs?: number; releaseMs?: number },
): T => {
  const ceiling = db(options.ceilingDb);
  const peaks = new Float32Array(lengthOf(source));
  for (const channel of channelsOf(source)) {
    oversampled(channel, 4, (block, firstIndex) => {
      for (let index = 0; index < block.length; index += 1) {
        const position = Math.floor((firstIndex + index) / 4);
        if (position < 0 || position >= peaks.length) continue;
        const level = Math.abs(block[index]!);
        if (level > peaks[position]!) peaks[position] = level;
      }
    });
  }
  const wanted = new Float32Array(peaks.length);
  for (let index = 0; index < peaks.length; index += 1) {
    wanted[index] = peaks[index]! > ceiling ? ceiling / peaks[index]! : 1;
  }
  const reach = Math.max(2, Math.round(((options.lookaheadMs ?? 1.5) / 1000) * SR));
  const floor = slidingMinimum(wanted, reach);
  const release = coefficient(options.releaseMs ?? 40);
  let state = 1;
  for (let index = 0; index < floor.length; index += 1) {
    const target = floor[index]!;
    state = target < state ? target : target + release * (state - target);
    floor[index] = state;
  }
  const half = Math.floor(reach / 2);
  return applyGain(source, boxcar(boxcar(floor, half), reach - half));
};

const lowSplit = <T extends Audio>(source: T, frequency: number): T =>
  svf(svf(source, "low", frequency, Math.SQRT1_2), "low", frequency, Math.SQRT1_2);
const highSplit = <T extends Audio>(source: T, frequency: number): T =>
  svf(svf(source, "high", frequency, Math.SQRT1_2), "high", frequency, Math.SQRT1_2);
const aligned = <T extends Audio>(source: T, frequency: number): T => svf(source, "all", frequency, Math.SQRT1_2);

export const splitBands = (source: Stereo, crossovers: readonly number[]): Stereo[] => {
  const bands: Stereo[] = [];
  let rest = source;
  crossovers.forEach((frequency, index) => {
    let low = lowSplit(rest, frequency);
    rest = highSplit(rest, frequency);
    for (const later of crossovers.slice(index + 1)) low = aligned(low, later);
    bands.push(low);
  });
  bands.push(rest);
  return bands;
};

export const joinBands = (bands: readonly Stereo[]): Stereo => {
  const out = stereo(bands[0]?.left.length ?? 0);
  for (const band of bands) {
    for (let index = 0; index < out.left.length; index += 1) {
      out.left[index]! += band.left[index]!;
      out.right[index]! += band.right[index]!;
    }
  }
  return out;
};

export const multiband = (
  source: Stereo,
  crossovers: readonly number[],
  process: (band: Stereo, index: number) => Stereo,
): Stereo => joinBands(splitBands(source, crossovers).map(process));

export const squash = (
  source: Stereo,
  options: { amount?: number; crossovers?: readonly number[]; upDb?: number; downDb?: number; timeScale?: number } = {},
): Stereo => {
  const amount = options.amount ?? 0.4;
  const time = options.timeScale ?? 1;
  const upper = options.downDb ?? -24;
  const lower = options.upDb ?? -38;
  const timing = [
    [30, 160],
    [15, 110],
    [8, 80],
  ] as const;
  return multiband(source, options.crossovers ?? [120, 2500], (band, index) => {
    const [attack, release] = timing[Math.min(index, timing.length - 1)] ?? [15, 110];
    const level = follow(linkedPeak(band), attack * time, release * time);
    const gain = new Float32Array(level.length);
    for (let position = 0; position < gain.length; position += 1) {
      const current = 20 * Math.log10(level[position]! + 1e-7);
      const change =
        current > upper
          ? (upper - current) * 0.75
          : current < lower && current > -80
            ? Math.min(18, (lower - current) * 0.6)
            : 0;
      gain[position] = db(change * amount);
    }
    return applyGain(band, gain);
  });
};

export const duck = (
  grid: Grid,
  events: ReadonlyArray<{ step: number; vel: number }>,
  options: { depthDb: number; attackMs?: number; holdMs?: number; releaseMs?: number; early?: number },
): Float32Array => {
  const depth = -Math.abs(options.depthDb);
  const attack = Math.max(1, Math.round(((options.attackMs ?? 1.5) / 1000) * SR));
  const hold = Math.round(((options.holdMs ?? 25) / 1000) * SR);
  const release = Math.max(1, Math.round(((options.releaseMs ?? 110) / 1000) * SR));
  const early = Math.round(((options.early ?? 1.5) / 1000) * SR);
  const change = new Float32Array(grid.length);
  for (const event of events) {
    const start = grid.sample(event.step) - early;
    const amount = depth * Math.min(1, event.vel);
    for (let index = 0; index < attack + hold + release; index += 1) {
      const position = start + index;
      if (position < 0 || position >= change.length) continue;
      const shape =
        index < attack
          ? index / attack
          : index < attack + hold
            ? 1
            : 0.5 + 0.5 * Math.cos((Math.PI * (index - attack - hold)) / release);
      const value = amount * shape;
      if (value < change[position]!) change[position] = value;
    }
  }
  for (let index = 0; index < change.length; index += 1) change[index] = db(change[index]!);
  return change;
};
