import { fileURLToPath } from "node:url";
import { SR, svf, varispeed } from "../../../../common/src/index.ts";
import { readMiniseed } from "./miniseed.ts";

export const SLIDE = Date.UTC(2023, 8, 16, 12, 35) / 1000;
export const DAY = 86400;

const known = new Map<string, { start: number; samples: Float64Array }>();

const load = (name: string): { start: number; samples: Float64Array } => {
  const found = known.get(name);
  if (found !== undefined) return found;
  const trace = readMiniseed(fileURLToPath(new URL("../../assets/seismograms/" + name + ".mseed", import.meta.url)));
  if (Math.abs(trace.rate - 1) > 1e-6) throw new Error("1秒ごとの記録ではありません: " + name);
  const samples = trace.samples;
  let last = 0;
  for (let index = 0; index < samples.length; index += 1) {
    if (Number.isNaN(samples[index]!)) continue;
    for (let gap = last + 1; gap < index; gap += 1) {
      samples[gap] = samples[last]! + ((samples[index]! - samples[last]!) * (gap - last)) / (index - last);
    }
    last = index;
  }
  const record = { start: trace.start, samples: withoutDrift(samples, 0.0025) };
  known.set(name, record);
  return record;
};

const withoutDrift = (input: Float64Array, cutoffHz: number): Float64Array => {
  const angle = 2 * Math.PI * cutoffHz;
  const alpha = Math.sin(angle) / Math.SQRT2;
  const cosine = Math.cos(angle);
  const b0 = (1 + cosine) / 2 / (1 + alpha);
  const b1 = -(1 + cosine) / (1 + alpha);
  const a1 = (-2 * cosine) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  let audio = input;
  for (let pass = 0; pass < 2; pass += 1) {
    const out = new Float64Array(audio.length);
    let x1 = audio[0]!;
    let x2 = x1;
    let y1 = 0;
    let y2 = 0;
    for (let index = 0; index < audio.length; index += 1) {
      const x = audio[index]!;
      const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      out[index] = y;
    }
    audio = out;
  }
  return audio;
};

const SEICHE_HZ = 0.01088;
const RUN_IN = 1200;

const swingOnly = (samples: Float32Array): Float32Array =>
  svf(svf(samples, "band", SEICHE_HZ * SR, 2.5), "band", SEICHE_HZ * SR, 2.5);

export const listen = (
  name: string,
  fromUtc: number,
  speed: number,
  length: number,
  options: { seicheOnly?: boolean } = {},
): Float32Array => {
  const { start, samples } = load(name);
  const from = Math.floor(fromUtc - start) - 32;
  const lead = Math.round(((fromUtc - start - from) / speed) * SR);
  const to = from + 64 + Math.ceil(((length + lead) / SR) * speed);
  const heard = Float32Array.from(samples.slice(from - RUN_IN, to));
  const kept = (options.seicheOnly === true ? swingOnly(heard) : heard).slice(RUN_IN);
  return varispeed(kept, speed / SR).slice(lead, lead + length);
};

export const speedFor = (stepSec: number, stepsPerDay: number): number => DAY / (stepsPerDay * stepSec);
