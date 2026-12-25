import { join } from "node:path";
import {
  clamp,
  db,
  eq,
  follow,
  highpass,
  linkedPeak,
  lowpass,
  mixInto,
  scale,
  SR,
  stereo,
  svf,
  varispeed,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { RAW } from "./fetch.ts";
import { banked } from "./kit.ts";
import { fetchTrace, type Request, type Trace } from "./seismic.ts";
import { barSample, HIGH_REED, LOW_REED } from "./theory.ts";

type Station = Omit<Request, "cha">;

export const EKONA: Station = { net: "XB", sta: "CM09", loc: "01", from: "2006-05-01T00:00:00", to: "2006-05-29T00:00:00" };
export const TAMANRASSET: Station = { net: "G", sta: "TAM", loc: "00", from: "2026-12-01T00:00:00", to: "2026-12-25T00:00:00" };

export const REQUESTS: readonly Request[] = [
  { ...EKONA, cha: "LHZ" },
  { ...EKONA, cha: "LHN" },
  { ...EKONA, cha: "LHE" },
  { ...TAMANRASSET, cha: "LHZ" },
  { ...TAMANRASSET, cha: "LHN" },
  { ...TAMANRASSET, cha: "LHE" },
];

export const tracePath = (request: Request): string =>
  join(RAW, "seismic", [request.net, request.sta, request.loc, request.cha, request.from.slice(0, 10), request.to.slice(0, 10)].join("_") + ".csv");

const traceOf = (request: Request): Promise<Trace> => fetchTrace(request, tracePath(request));

const even = (audio: Float32Array, windowMs: number, strength: number): Float32Array => {
  const level = follow(linkedPeak(audio), windowMs * 0.25, windowMs);
  const sorted = Float32Array.from({ length: Math.ceil(level.length / 480) }, (_, index) => level[index * 480]!).sort();
  const middle = sorted[Math.floor(sorted.length / 2)]! || 1e-9;
  const out = new Float32Array(audio.length);
  for (let index = 0; index < out.length; index += 1) {
    out[index] = (audio[index]! / middle) * (middle / Math.max(level[index]!, middle * 0.05)) ** strength;
  }
  return out;
};

const component = async (station: Station, cha: string, dayFrom: number, seconds: number, speed: number): Promise<Float32Array> => {
  const trace = await traceOf({ ...station, cha });
  const perSample = speed * trace.rate;
  const first = Math.round(dayFrom * 86400 * trace.rate);
  const count = Math.ceil(seconds * perSample) + 64;
  const cut = new Float32Array(count);
  const until = Math.min(trace.samples.length, first + count);
  let mean = 0;
  for (let index = first; index < until; index += 1) mean += trace.samples[index]!;
  mean /= Math.max(1, until - first);
  for (let index = first; index < until; index += 1) cut[index - first] = trace.samples[index]! - mean;
  return varispeed(cut, new Float32Array(Math.round(seconds * SR)).fill(perSample / SR));
};

export type EarthClip = { station: Station; day: number; seconds: number; speed: number; low: number; high: number; flat: number };

const clipKey = (clip: EarthClip, label: string): string =>
  ["earth/" + label, clip.station.sta, clip.station.from.slice(0, 7), clip.day.toFixed(3), clip.seconds.toFixed(2), String(clip.speed), String(clip.low), String(clip.high), String(clip.flat)].join("_");

export const prepareEarth = async (clip: EarthClip, label: string): Promise<{ key: string; audio: Stereo }> => {
  const [up, north, east] = await Promise.all(
    ["LHZ", "LHN", "LHE"].map(async (cha) => {
      const moved = await component(clip.station, cha, clip.day, clip.seconds, clip.speed);
      return even(lowpass(highpass(moved, clip.low, 24), clip.high, 24), 260, clip.flat);
    }),
  );
  const audio = stereo(up!.length);
  for (let index = 0; index < up!.length; index += 1) {
    audio.left[index] = 0.12 * (up![index]! * 0.8 + north![index]! * 0.75);
    audio.right[index] = 0.12 * (up![index]! * 0.8 + east![index]! * 0.75);
  }
  return { key: clipKey(clip, label), audio };
};

export const KERMADEC_ARRIVAL = 15 + (10 * 3600 + 58 * 60 + 55) / 86400;
export const NIAS_ARRIVAL = 15 + (15 * 3600 + 40 * 60 + 58) / 86400;
export const QUAKE_SPEED = 4096;
export const QUAKE_GAP_SEC = ((NIAS_ARRIVAL - KERMADEC_ARRIVAL) * 86400) / QUAKE_SPEED;
const CLIMB_SPEED = 8192;
const CLIMB_BARS = 23;
const CLIMB_SEC = barSample(CLIMB_BARS) / SR;
export const QUAKE_LEAD_SEC = 0.03;

export const CLIPS = {
  dawn: { station: EKONA, day: 8.5, seconds: 43, speed: 4096, low: 95, high: 520, flat: 0.72 },
  climb: { station: EKONA, day: KERMADEC_ARRIVAL - (CLIMB_SEC * CLIMB_SPEED) / 86400, seconds: CLIMB_SEC, speed: CLIMB_SPEED, low: 230, high: 1200, flat: 0.72 },
  quake: { station: EKONA, day: KERMADEC_ARRIVAL - (QUAKE_LEAD_SEC * QUAKE_SPEED) / 86400, seconds: 8.2, speed: QUAKE_SPEED, low: 45, high: 1900, flat: 0.45 },
  today: { station: TAMANRASSET, day: 21.9, seconds: 44, speed: 4096, low: 95, high: 520, flat: 0.72 },
} as const satisfies Record<string, EarthClip>;

export type ClipName = keyof typeof CLIPS;

export const earthClip = (name: ClipName): Stereo =>
  banked(clipKey(CLIPS[name], name), () => {
    throw new Error("地震計の音がありません。node src/prepare.ts を先に実行してください: " + name);
  });

const ring = (audio: Stereo, frequency: number, q: number): Stereo => svf(svf(audio, "band", frequency, q), "band", frequency, q * 0.6);

export const lines = (audio: Stereo, q: number): Stereo => {
  const out = stereo(audio.left.length);
  for (const [frequency, gain] of [
    [LOW_REED, 1],
    [HIGH_REED, 1],
    [LOW_REED * 2, 0.45],
    [HIGH_REED * 2, 0.45],
  ] as const) {
    mixInto(out, ring(audio, frequency, q), 0, { gain });
  }
  return out;
};

export const earthBed = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const dawn = earthClip("dawn");
  const opened = stereo(dawn.left.length);
  mixInto(opened, dawn, 0, { gain: 0.55 });
  mixInto(opened, lines(dawn, 34), 0, { gain: 5.2 });
  const length = opened.left.length;
  const shape = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const bar = index / barSample(1);
    const rise = clamp((bar - 1) / 2.4, 0, 1);
    const level = bar < 14 ? -1 : bar < 19 ? -1 - (bar - 14) * 0.8 : -5 - (bar - 19) * 0.9;
    const fall = clamp((length - index) / SR / 3, 0, 1);
    shape[index] = db(level) * Math.sin((rise * Math.PI) / 2) ** 2 * fall ** 2;
  }
  mixInto(out, scale(opened, shape), 0);

  const today = earthClip("today");
  const closing = stereo(today.left.length);
  mixInto(closing, today, 0, { gain: 0.5 });
  mixInto(closing, lines(today, 34), 0, { gain: 5 });
  const start = barSample(232);
  const until = Math.min(closing.left.length, barSample(249.7) - start);
  const fade = new Float32Array(closing.left.length);
  for (let index = 0; index < until; index += 1) {
    const bar = index / barSample(1);
    const rise = clamp(bar / 8, 0, 1);
    const fall = clamp((until - index) / SR / 3.5, 0, 1);
    fade[index] = db(-3 + clamp((bar - 8) / 14, 0, 1) * 4) * Math.sin((rise * Math.PI) / 2) ** 2 * Math.sin((fall * Math.PI) / 2) ** 1.5;
  }
  mixInto(out, scale(closing, fade), start);

  return out;
};

export const CLIMB = { to: 159, startHz: 0.0392, endHz: 0.0605, startDay: 12.6, endDay: 15.1 } as const;

export const climbLine = (length: number): Float32Array => {
  const { speed, day } = CLIPS.climb;
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const now = day + ((index / SR) * speed) / 86400;
    const amount = clamp((now - CLIMB.startDay) / (CLIMB.endDay - CLIMB.startDay), 0, 1.08);
    out[index] = (CLIMB.startHz + (CLIMB.endHz - CLIMB.startHz) * amount) * speed;
  }
  return out;
};

export const earthClimb = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const climb = earthClip("climb");
  const length = climb.left.length;
  const line = climbLine(length);
  const above = line.map((value) => value * 2);
  const follow = (cutoff: Float32Array, q: number): Stereo => svf(svf(climb, "band", cutoff, q), "band", cutoff, q * 0.7);
  const mixed = stereo(length);
  mixInto(mixed, climb, 0, { gain: 0.16 });
  mixInto(mixed, follow(line, 13), 0, { gain: 2.8 });
  mixInto(mixed, follow(above, 13), 0, { gain: 1.9 });
  const start = barSample(CLIMB.to) - length;
  const shape = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const along = index / length;
    const edge = clamp((length - index) / (0.03 * SR), 0, 1);
    shape[index] = db(-22 + 24 * along ** 1.15) * Math.sin(clamp(along / 0.08, 0, 1) * (Math.PI / 2)) ** 2 * edge;
  }
  mixInto(out, eq(scale(mixed, shape), [{ kind: "highShelf", hz: 900, db: 4 }]), start);
  return out;
};
