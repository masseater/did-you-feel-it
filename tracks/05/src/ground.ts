import {
  chorus,
  compress,
  db,
  drive,
  duck,
  eq,
  fade,
  lerp,
  mixInto,
  normalize,
  pitched,
  scale,
  settle,
  SR,
  stereo,
  sum,
  toMono,
  varispeed,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { barOf } from "./chimes.ts";
import { snares } from "./drums.ts";
import { bowNotes, leadNotes, type Bowed } from "./music.ts";
import { LEAD_MS, led } from "./onset.ts";
import { asset } from "./plan.ts";

const SHORT = {
  violins: [62, 66, 69, 72, 76, 79],
  violas: [52, 55, 59, 62, 65],
} as const;
const LONG = {
  violins: [55, 57, 59, 62, 66, 69, 72, 76, 79, 83, 86],
  violas: [48, 50, 52, 55, 59, 62, 65, 69, 72, 76, 79],
} as const;
const CENTS: Readonly<Record<string, number>> = { violins_66_2: 25, violins_76_1: 10, violins_76_2: 22, violas_52_1: 20, violas_52_2: 20, violas_55_2: 8 };

type Family = keyof typeof SHORT;

const closest = (list: readonly number[], midi: number): number =>
  list.reduce((best, item) => (Math.abs(item - midi) < Math.abs(best - midi) ? item : best));

const cut = new Map<string, Stereo>();
const bounced = (family: Family, midi: number, turn: number): Stereo => {
  const zone = closest(SHORT[family], midi);
  const name = family + "_" + String(zone) + "_" + String((turn % 2) + 1);
  const key = name + "/" + String(midi);
  const known = cut.get(key);
  if (known !== undefined) return known;
  const made = led(pitched(asset("bows/" + name + ".flac"), midi - zone + (CENTS[name] ?? 0) / 100), { searchMs: 70, fadeMs: 4 });
  cut.set(key, made);
  return made;
};

const lasting = (audio: Stereo, sec: number): Stereo => {
  const frames = Math.min(audio.left.length, Math.round((sec + 0.09) * SR));
  return fade({ left: audio.left.slice(0, frames), right: audio.right.slice(0, frames) }, 0, 0.09);
};

export const renderLead = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const early = Math.round((LEAD_MS / 1000) * SR);
  leadNotes.forEach((note, index) => {
    const start = grid.sample(note.step) - early;
    if (start > grid.length || start < -2 * SR) return;
    const gain = db((note.vel - 1) * 20);
    const sec = grid.sec(note.len);
    mixInto(out, lasting(bounced("violins", note.midi, index), sec), start, { gain: gain * 0.7, pan: -0.28 });
    mixInto(out, lasting(bounced("violas", note.midi - 12, index), sec), start, { gain: gain * 0.55, pan: 0.32 });
    mixInto(out, barOf("hand", note.midi), start, { gain: gain * 0.34, pan: 0.12 });
    mixInto(out, barOf("vibes", note.midi), start, { gain: gain * 0.3, pan: -0.08 });
  });
  return out;
};

const strung = new Map<string, Float32Array>();
const drawnAt = (family: Family, zone: number): Float32Array => {
  const key = family + "/" + String(zone);
  const known = strung.get(key);
  if (known !== undefined) return known;
  const made = normalize(toMono(asset("strings/" + family + "_" + String(zone) + ".flac")));
  strung.set(key, made);
  return made;
};

const bow = (family: Family, note: Bowed, midi: number, heldSec: number, cents: number, skipSec: number): Float32Array => {
  const length = Math.round((heldSec + 0.3) * SR);
  const zone = closest(LONG[family], midi);
  const slid = note.tag === "settle";
  const swing = settle(length, { depth: slid ? 0.8 : 0, delaySec: 0.05 });
  const speeds = new Float32Array(length);
  const level = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const slide = slid ? -3 * (1 - Math.min(1, sec / 0.09)) ** 2 : -0.4 * (1 - Math.min(1, sec / 0.06)) ** 2;
    speeds[index] = 2 ** ((midi - zone + cents / 100 + slide + swing[index]!) / 12);
    const amount = Math.min(1, sec / heldSec);
    const release = sec < heldSec ? 1 : Math.max(0, 1 - (sec - heldSec) / 0.28) ** 2;
    level[index] = Math.min(1, sec / 0.035) * (1 + 0.35 * Math.exp(-sec / 0.12)) * lerp(0.86, 1.08, Math.sin(Math.PI * amount)) * release;
  }
  const source = drawnAt(family, zone).subarray(Math.round(skipSec * SR));
  const read = varispeed(source, speeds);
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) out[index] = (read[index] ?? 0) * level[index]!;
  return fade(out, 0.002, 0.01);
};

export const renderBow = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const note of bowNotes) {
    const start = grid.sample(note.step);
    if (start > grid.length || start < -4 * SR) continue;
    const held = grid.sec(note.len);
    const gain = db((note.vel - 1) * 20);
    const voices = [
      { family: "violins", midi: note.midi, cents: 5, skip: 0.12, level: 0.6, pan: -0.42 },
      { family: "violins", midi: note.midi, cents: -6, skip: 0.31, level: 0.46, pan: 0.1 },
      { family: "violas", midi: note.midi, cents: 0, skip: 0.18, level: 0.5, pan: 0.45 },
      ...(note.full ? [{ family: "violas", midi: note.midi - 12, cents: 3, skip: 0.15, level: 0.5, pan: 0.2 } as const] : []),
      ...(note.full ? [{ family: "violins", midi: note.midi + 12, cents: -3, skip: 0.2, level: 0.26, pan: -0.15 } as const] : []),
    ] as const;
    for (const { family, midi, cents, skip, level, pan } of voices) {
      const line = bow(family, note, midi, held, cents, skip);
      mixInto(out, { left: line, right: line }, start, { gain: gain * level, pan });
    }
  }
  return out;
};

export const grounded = (audio: Stereo, grid: Grid): Stereo => {
  const pressed = compress(audio, { thresholdDb: -20, ratio: 2.5, attackMs: 12, releaseMs: 120, makeupDb: 3 });
  const warm = eq(drive(pressed, { shape: "tube", gainDb: 6, trimDb: -4 }), [
    { kind: "lowCut", hz: 190, slope: 24 },
    { kind: "bell", hz: 420, db: 1.5, q: 0.8 },
    { kind: "bell", hz: 1400, db: 2.5, q: 0.8 },
    { kind: "bell", hz: 3100, db: 2, q: 0.9 },
    { kind: "highCut", hz: 11000, slope: 12 },
  ]);
  const wide = sum(scale(warm, 0.82), scale(chorus(warm, { depthMs: 3, rateHz: 0.31, voices: 2, mix: 1 }), 0.3));
  return scale(wide, duck(grid, snares, { depthDb: 2, attackMs: 2, holdMs: 20, releaseMs: 90 }));
};
