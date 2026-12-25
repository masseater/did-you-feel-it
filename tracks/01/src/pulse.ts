import {
  clamp,
  db,
  drive,
  eq,
  highpass,
  lowpass,
  mixInto,
  readAudio,
  scale,
  slice,
  SR,
  stereo,
  sum,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import { banked, onsetOf } from "./kit.ts";
import { blow, longClarinet, zeroOf } from "./reed.ts";
import { HIGH_REED } from "./theory.ts";

const GROUND_HZ = HIGH_REED / 4;
const DRUM_HZ = 42.5;

const struck = (folder: string, name: string, ratio: number, seconds: number, key: string): Stereo =>
  banked("pulse/" + key, () => {
    const raw = readAudio(rawPath({ source: "vcsl", path: folder + name + ".wav" }));
    const start = onsetOf(raw, 0.1);
    const moved = varispeed(slice(raw, Math.max(0, start - 48), start + Math.round(seconds * ratio * SR)), ratio);
    return scale(moved, 1 / Math.max(1e-6, moved.left.reduce((top, value) => Math.max(top, Math.abs(value)), 0)));
  });

const skin = (): Stereo => struck("Membranophones/Struck Membranophones/Bass Drum 2/", "bassdrum_hit_ff", GROUND_HZ / DRUM_HZ, 7, "skin");
const knuckle = (): Stereo => struck("Membranophones/Struck Membranophones/Bass Drum 3 - Legacy/", "bdrum_muted_fff_rr1", 0.72, 2, "knuckle");
const metal = (): Stereo => struck("Idiophones/Struck Idiophones/Gong 1/", "gong_fff", 0.5, 9, "metal");

const arch = (length: number, riseSec: number, holdSec: number, fallSec: number): Float32Array => {
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const rise = Math.sin((clamp(sec / riseSec, 0, 1) * Math.PI) / 2) ** 2;
    const fall = 10 ** ((-24 / 20) * Math.max(0, (sec - holdSec) / fallSec));
    out[index] = rise * fall * clamp((length / SR - sec) / 0.4, 0, 1);
  }
  return out;
};

export const giantReed = (seconds: number, open: number): Stereo => {
  const length = Math.round(seconds * SR);
  const tone = (ratio: number, level: 1 | 2 | 3, cents: number): Stereo => {
    const reed = longClarinet(50, level);
    return blow(reed, { frequency: HIGH_REED * ratio * 2 ** (cents / 1200), length, start: zeroOf(reed) });
  };
  const voices = stereo(length);
  mixInto(voices, tone(0.25, 3, 0), 0, { gain: 1 });
  mixInto(voices, tone(0.5, 3, 4), 0, { gain: 0.5, pan: -0.55 });
  mixInto(voices, tone(0.5, 3, -4), 0, { gain: 0.5, pan: 0.55 });
  mixInto(voices, tone(1, 2, 0), 0, { gain: 0.28 });
  const cutoff = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    cutoff[index] = 130 + open * Math.sin(Math.PI * clamp(sec / 2.2, 0, 1) ** 0.7) ** 1.5 + open * 0.25 * Math.exp(-sec / 0.12);
  }
  return lowpass(drive(scale(voices, 2.4), { shape: "tube", gainDb: 8, trimDb: -6 }), cutoff, 24);
};

export type PulseWeight = "bare" | "under";

export const pulsesOf = (grid: Grid, notes: readonly Note[], weight: (bar: number) => PulseWeight): Stereo => {
  const out = stereo(grid.length);
  const bareReed = scale(giantReed(4.6, 900), arch(Math.round(4.6 * SR), 0.05, 1.2, 2.6));
  const underReed = scale(highpass(giantReed(3.4, 1500), 105, 24), arch(Math.round(3.4 * SR), 0.03, 0.9, 1.8));
  const shimmer = eq(highpass(lowpass(metal(), 2600, 12), 160, 12), [{ kind: "bell", hz: 420, db: -4, q: 0.8 }]);
  for (const note of notes) {
    const bar = note.step / 16;
    const start = grid.sample(note.step);
    if (weight(bar) === "bare") {
      const hit = sum(scale(skin(), 0.95), scale(lowpass(knuckle(), 900, 12), 0.34), scale(shimmer, 0.12));
      mixInto(out, hit, start - 48, { gain: note.vel * 0.8 });
      mixInto(out, bareReed, start, { gain: note.vel * db(-4) });
    } else {
      mixInto(out, highpass(scale(knuckle(), 0.3), 90, 24), start - 48, { gain: note.vel * 0.8 });
      mixInto(out, scale(shimmer, 0.16), start - 48, { gain: note.vel });
      mixInto(out, underReed, start, { gain: note.vel * db(-6) });
    }
  }
  return out;
};
