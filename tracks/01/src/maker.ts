import {
  at,
  byTime,
  compress,
  db,
  eq,
  fade,
  highpass,
  lengthOf,
  mixInto,
  needle,
  random,
  readAudio,
  rmsDb,
  scale,
  seated,
  slice,
  SR,
  stereo,
  strokes,
  sum,
  toMono,
  toStereo,
  vault,
  varispeed,
  voiceLine,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import { fills, HEADS } from "./form.ts";
import { banked, kitShots } from "./kit.ts";
import { tongued } from "./lead.ts";
import { bassAnswers } from "./lines.ts";
import { motion } from "./motion.ts";
import { HANDS } from "./sources.ts";
import { BAR, BEAT, HIGH_REED, LOW_REED, PULSES } from "./theory.ts";
import { answers } from "./tunes.ts";

const top = (audio: Stereo): Stereo => {
  let peak = 1e-6;
  for (const side of [audio.left, audio.right]) for (const value of side) peak = Math.max(peak, Math.abs(value));
  return scale(audio, 1 / peak);
};

const roomy = (audio: Float32Array | Stereo, seconds = 0.8): Stereo => {
  const out = stereo(lengthOf(audio) + Math.round(seconds * SR));
  mixInto(out, audio, 0);
  return out;
};

export const keyKnock = (): Stereo =>
  banked("hands/key", () => {
    const raw = highpass(readAudio(rawPath(HANDS.multiphonic)), 90, 12);
    const cut = (from: number, seconds: number, fadeOut: number): Stereo =>
      top(fade(slice(raw, Math.round(from * SR), Math.round((from + seconds) * SR)), 0.0004, fadeOut));
    const pad = cut(21.0763, 0.17, 0.1);
    const lever = cut(22.8203, 0.05, 0.035);
    const out = stereo(pad.left.length);
    mixInto(out, eq(pad, [{ kind: "bell", hz: 800, db: 2, q: 1.2 }]), 0, { gain: 1 });
    mixInto(out, highpass(lever, 1800, 12), 0, { gain: 0.42 });
    return top(out);
  });

export const keysAt = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const click = roomy(keyKnock());
  const near = sum(click, scale(vault(click), db(-7)));
  for (const hit of events) mixInto(out, near, grid.sample(hit.step), { gain: hit.vel });
  return out;
};

const slapped = (hz: number): Stereo =>
  banked("hands/slap_" + hz.toFixed(0), () => {
    const raw = readAudio(rawPath(HANDS.slap));
    return top(fade(varispeed(raw, hz / 105.9), 0.0003, 0.12));
  });

export const fillHits = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const chance = random("fill");
  const rims = kitShots("rimshot");
  const sticks = kitShots("stick");
  fills.forEach((hit, index) => {
    const place = index % 6;
    const start = grid.sample(hit.step);
    const last = place === 5;
    const pitch = last ? HIGH_REED : LOW_REED;
    const reed = tongued(50, place < 2 ? 3 : place < 4 ? 2 : 1, place % 2 === 0 ? 1 : 2);
    const tongue = fade(slice(varispeed(reed.audio, pitch / reed.hz), 0, Math.round(0.42 * SR)), 0.02, 0.2);
    const rim = rims[Math.max(0, rims.length - 1 - Math.floor(place / 2))]!.audio;
    const stick = sticks[Math.max(0, sticks.length - 1 - (place % 2))]!.audio;
    const pan = place % 2 === 0 ? -0.18 : 0.18;
    mixInto(out, rim, start - 24, { gain: hit.vel * 0.62, pan: pan * 0.5 });
    mixInto(out, stick, start - 24, { gain: hit.vel * 0.34, pan: -pan });
    mixInto(out, slapped(pitch), start, { gain: hit.vel * 0.8 });
    mixInto(out, tongue, start - Math.round((0.006 * SR * reed.hz) / pitch), { gain: hit.vel * 0.42 * chance.range(0.95, 1.05), pan });
  });
  return out;
};

const holes = HEADS.map((bar): Hit => ({ step: at(bar, 1.7), vel: bar === 64 ? 1 : 0.85, tag: "needle", free: true }));
const beats = PULSES.map((bar): Hit => ({ step: at(bar), vel: 0.8, tag: "needle", free: true }));
const written = [...answers, ...bassAnswers].map((hit): Hit => ({ ...hit, free: true }));

export const needleHits: Hit[] = byTime(holes, beats, written);

type Writing = { name: "swell" | "arrival" | "today"; bar: number; bars: number; gainDb: number; fadeIn: number; fadeOut: number; offset?: number };

const WRITINGS: readonly Writing[] = [
  { name: "swell", bar: 0, bars: 3.2, gainDb: -11, fadeIn: 0.002, fadeOut: 3 },
  { name: "swell", bar: 3.2, bars: 15.8, gainDb: -22, fadeIn: 1, fadeOut: 1.5, offset: 13 },
  ...PULSES.filter((bar) => bar > 0).map(
    (bar): Writing => ({ name: "swell", bar, bars: 2.4, gainDb: bar < 60 || (bar > 127 && bar < 160) || bar > 230 ? -13 : -15, fadeIn: 0.001, fadeOut: 2, offset: bar }),
  ),
  { name: "arrival", bar: 128.06, bars: 0.9, gainDb: -12, fadeIn: 0.002, fadeOut: 0.8 },
  { name: "today", bar: 252, bars: 10.5, gainDb: -12, fadeIn: 0.8, fadeOut: 7 },
];

const HOLE_DB = -31;
const TICK_RATIO = 5;
const ATTACK = Math.round(0.011 * SR);
const INK = { thresholdDb: -28, ratio: 4, attackMs: 0.04, releaseMs: 22, makeupDb: 3 } as const;

const calm = (scratch: Float32Array, from = 1): Float32Array => {
  const half = Math.round(0.02 * SR);
  const flat = Math.round(0.0008 * SR);
  const slope = Math.round(0.003 * SR);
  const gain = new Float32Array(scratch.length).fill(1);
  let total = 0;
  for (let index = 0; index <= half; index += 1) total += (scratch[index] ?? 0) ** 2;
  for (let index = 1; index + 1 < scratch.length; index += 1) {
    total += (scratch[index + half] ?? 0) ** 2 - (scratch[index - half - 1] ?? 0) ** 2;
    const bend = Math.abs(scratch[index + 1]! - 2 * scratch[index]! + scratch[index - 1]!);
    const limit = TICK_RATIO * Math.sqrt(Math.max(total, 1e-14) / (2 * half + 1));
    if (index < from || bend <= limit) continue;
    for (let offset = -flat - slope; offset <= flat + slope; offset += 1) {
      const place = index + offset;
      if (place < 0 || place >= scratch.length) continue;
      const share = 0.5 + 0.5 * Math.cos((Math.PI * Math.max(0, Math.abs(offset) - flat)) / slope);
      gain[place] = Math.min(gain[place]!, 1 - (1 - limit / bend) * share);
    }
  }
  return scratch.map((value, index) => value * gain[index]!);
};

const inked = (scratch: Float32Array): Stereo => {
  const upper = (audio: Stereo): number => rmsDb(highpass(audio, 1200, 24), 0, lengthOf(audio));
  const raw = toStereo(scratch);
  const smooth = compress(scale(raw, db(-24 - upper(raw))), INK);
  return scale(smooth, db(HOLE_DB - upper(smooth)));
};

export const needles = (grid: Grid): Stereo => {
  const paper = stereo(grid.length);
  const pool = strokes({ from: 0.45, to: 0.95 }).map((stroke) => calm(toMono(stroke), ATTACK));
  const chance = random("needles");
  for (const writing of WRITINGS) {
    const length = Math.round(writing.bars * BAR * SR);
    const cycles = (writing.bars * BAR) / BEAT;
    const path = motion(writing.name, writing.offset ?? 0, cycles);
    const scratch = fade(calm(needle(path, length, { seed: "needle/" + String(writing.bar), floor: 0.01, exponent: 1.25 })), writing.fadeIn, writing.fadeOut);
    mixInto(paper, seated(roomy(scratch)), grid.sample(at(writing.bar)), { gain: db(writing.gainDb) });
  }
  for (const hit of [...beats, ...written]) {
    const stroke = chance.pick(pool);
    mixInto(paper, seated(roomy(stroke)), grid.sample(hit.step), { gain: db(hit.tag === "ask" ? -8 : -12) * hit.vel });
  }
  const out = compress(paper, INK);
  for (const hit of holes) {
    const length = Math.round(BEAT * 0.62 * SR);
    const scratch = fade(calm(needle(motion("arrival", 0, 1.7), length, { seed: "hole/" + String(hit.step), exponent: 0.5 })), 0.001, 0.05);
    mixInto(out, seated(inked(scratch)), grid.sample(hit.step), { gain: hit.vel });
  }
  return out;
};

export const VOICE_SEC = 2.249;

export type Spoken = { step: number; dry: boolean; gainDb: number };

export const spokenBefore = (grid: Grid, bar: number, gapSteps: number): number => at(bar) - gapSteps - grid.stepOf(VOICE_SEC);

export const speak = (grid: Grid, spoken: readonly Spoken[]): Stereo => {
  const out = stereo(grid.length);
  for (const item of spoken) {
    const far = voiceLine("at-what-time-did-you-feel-the-earthquake");
    const near = voiceLine("dry/at-what-time-did-you-feel-the-earthquake");
    const shaped = roomy(item.dry
      ? sum(scale(eq(near, [{ kind: "lowCut", hz: 160, slope: 24 }, { kind: "bell", hz: 2600, db: 3, q: 0.8 }]), 0.7), scale(far, 0.35))
      : far);
    mixInto(out, shaped, grid.sample(item.step), { gain: db(item.gainDb) });
    mixInto(out, vault(shaped), grid.sample(item.step), { gain: db(item.gainDb - 13) });
  }
  return out;
};
