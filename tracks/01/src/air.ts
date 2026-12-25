import {
  clamp,
  comb,
  db,
  eq,
  fade,
  highpass,
  mixInto,
  random,
  readAudio,
  scale,
  slice,
  SR,
  stereo,
  toMono,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import { banked } from "./kit.ts";
import { HANDS } from "./sources.ts";
import { barSample, BEAT, LOW_REED } from "./theory.ts";

const GRAIN = Math.round(0.16 * SR);

type Grain = { from: number; gain: number };

const steadyGrains = (source: Float32Array): Grain[] => {
  const grains: Grain[] = [];
  for (let from = 0; from + GRAIN < source.length; from += Math.round(0.01 * SR)) {
    let power = 0;
    let peak = 0;
    for (let index = 0; index < GRAIN; index += 1) {
      const value = Math.abs(source[from + index]!);
      power += value * value;
      peak = Math.max(peak, value);
    }
    const level = Math.sqrt(power / GRAIN);
    if (level > db(-44) && peak < level * db(13.5)) grains.push({ from, gain: 0.12 / level });
  }
  return grains;
};

const flow = (source: Float32Array, grains: readonly Grain[], length: number, seed: string): Float32Array => {
  const chance = random("air/" + seed);
  const out = new Float32Array(length);
  for (let start = -GRAIN; start < length; start += GRAIN / 2) {
    const { from, gain } = grains[Math.floor(chance.next() * grains.length)]!;
    const back = chance.next() < 0.5;
    for (let index = 0; index < GRAIN; index += 1) {
      const place = start + index;
      if (place < 0 || place >= length) continue;
      const window = Math.sin((Math.PI * (index + 0.5)) / GRAIN);
      out[place]! += source[from + (back ? GRAIN - 1 - index : index)]! * window * gain;
    }
  }
  return out;
};

const blown = (): Stereo =>
  banked("air/flow", () => {
    const length = barSample(16);
    const source = highpass(toMono(readAudio(rawPath(HANDS.running))), 1100, 24);
    const grains = steadyGrains(source);
    const wide = { left: flow(source, grains, length, "left"), right: flow(source, grains, length, "right") };
    const tube = comb(wide, LOW_REED * 2, { feedback: -0.72, dampingHz: 9000 });
    const both = stereo(length);
    mixInto(both, wide, 0, { gain: 0.8 });
    mixInto(both, tube, 0, { gain: 0.2 });
    return eq(both, [
      { kind: "lowCut", hz: 2200, slope: 24 },
      { kind: "bell", hz: 4200, db: -5, q: 0.7 },
      { kind: "highShelf", hz: 7500, db: 11 },
    ]);
  });

export type Breeze = { from: number; to: number; gainDb: number; rate: number; depth: number };

export const airFlow = (grid: Grid, spans: readonly Breeze[]): Stereo => {
  const out = stereo(grid.length);
  const source = blown();
  const turn = source.left.length;
  for (const span of spans) {
    const start = barSample(span.from);
    const end = barSample(span.to);
    const edge = 0.35 * SR;
    for (let place = start; place < end; place += 1) {
      const beats = (place - start) / (BEAT * SR);
      const pulse = 0.5 + 0.5 * Math.cos(2 * Math.PI * span.rate * beats);
      const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * beats) / 8);
      const level = db(span.gainDb) * (1 - span.depth + span.depth * pulse) * (0.72 + 0.28 * breath) * clamp((place - start) / edge, 0, 1) * clamp((end - place) / edge, 0, 1);
      const from = (place + Math.round(turn * 0.37)) % turn;
      const seam = clamp(Math.min(from, turn - from) / 2400, 0, 1);
      out.left[place]! += source.left[from]! * level * seam;
      out.right[place]! += source.right[from]! * level * seam;
    }
  }
  return out;
};

const taken = (): Stereo =>
  banked("air/inhale", () => {
    const raw = readAudio(rawPath(HANDS.inhale));
    const cut = fade(slice(raw, Math.round(0.08 * SR), Math.round(0.86 * SR)), 0.05, 0.12);
    const shaped = eq(cut, [
      { kind: "lowCut", hz: 320, slope: 24 },
      { kind: "bell", hz: 1550, db: -11, q: 0.9 },
      { kind: "highShelf", hz: 4500, db: 6 },
      { kind: "highCut", hz: 11500, slope: 24 },
    ]);
    let peak = 1e-6;
    for (const value of shaped.left) peak = Math.max(peak, Math.abs(value));
    return scale(shaped, 1 / peak);
  });

export const inhales = (grid: Grid, places: ReadonlyArray<readonly [step: number, gainDb: number]>): Stereo => {
  const out = stereo(grid.length);
  const audio = taken();
  for (const [step, gainDb] of places) {
    mixInto(out, audio, grid.sample(step) - audio.left.length - Math.round(0.03 * SR), { gain: db(gainDb) });
  }
  return out;
};
