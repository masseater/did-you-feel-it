import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  compress,
  db,
  drive,
  eq,
  fade,
  mixInto,
  peakOf,
  readAudio,
  readRaw,
  scale,
  SR,
  stereo,
  toMono,
  transient,
  writeRaw,
  type EqMove,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import { BANK } from "./reed.ts";
import { KIT, kitPath, type KitHit, type Mic } from "./sources.ts";

export type Shot = { audio: Stereo; level: number };

type Recipe = {
  mics: Partial<Record<Mic, number>>;
  anchor: Mic;
  roomDb?: number;
  eq?: readonly EqMove[];
  attackDb?: number;
  sustainDb?: number;
  driveDb?: number;
  squeezeDb?: number;
  lengthSec: number;
  fadeSec: number;
  peakDb: number;
};

const RECIPES: Record<string, Recipe> = {
  kick: {
    mics: { kickmic: 0, mid: -9, oh: -13 },
    anchor: "kickmic",
    roomDb: -22,
    eq: [
      { kind: "lowCut", hz: 32, slope: 12 },
      { kind: "bell", hz: 60, db: 4, q: 1.1 },
      { kind: "bell", hz: 280, db: -7, q: 0.9 },
      { kind: "bell", hz: 3600, db: 7, q: 0.8 },
      { kind: "highShelf", hz: 7000, db: 3 },
    ],
    attackDb: 6,
    sustainDb: -7,
    driveDb: 5,
    lengthSec: 0.42,
    fadeSec: 0.24,
    peakDb: 0,
  },
  snare: {
    mics: { snaremic: 0, oh: -4, mid: -9 },
    anchor: "snaremic",
    roomDb: -14,
    eq: [
      { kind: "lowCut", hz: 110, slope: 24 },
      { kind: "bell", hz: 205, db: 4, q: 1.2 },
      { kind: "bell", hz: 480, db: -4, q: 1.1 },
      { kind: "bell", hz: 4200, db: 4, q: 0.8 },
      { kind: "highShelf", hz: 8500, db: 3 },
    ],
    attackDb: 4,
    driveDb: 5,
    lengthSec: 0.6,
    fadeSec: 0.35,
    peakDb: 0,
  },
  rimshot: {
    mics: { snaremic: 0, oh: -4, mid: -8 },
    anchor: "snaremic",
    roomDb: -12,
    eq: [
      { kind: "lowCut", hz: 130, slope: 24 },
      { kind: "bell", hz: 215, db: 4, q: 1.1 },
      { kind: "bell", hz: 520, db: -3, q: 1 },
      { kind: "highShelf", hz: 6500, db: 4 },
    ],
    attackDb: 3,
    driveDb: 4,
    lengthSec: 0.6,
    fadeSec: 0.35,
    peakDb: 0,
  },
  ghost: {
    mics: { snaremic: 0, oh: -5, mid: -10 },
    anchor: "snaremic",
    roomDb: -14,
    eq: [
      { kind: "lowCut", hz: 160, slope: 12 },
      { kind: "bell", hz: 400, db: -3, q: 1 },
      { kind: "highShelf", hz: 5500, db: 4 },
    ],
    attackDb: 2,
    lengthSec: 0.32,
    fadeSec: 0.18,
    peakDb: 0,
  },
  stick: {
    mics: { snaremic: 0, oh: -4, mid: -9 },
    anchor: "snaremic",
    roomDb: -10,
    eq: [{ kind: "lowCut", hz: 180, slope: 24 }, { kind: "bell", hz: 1700, db: 3, q: 1 }],
    lengthSec: 0.45,
    fadeSec: 0.3,
    peakDb: 0,
  },
  hat: {
    mics: { oh: 0, snaremic: -5, mid: -10 },
    anchor: "oh",
    eq: [
      { kind: "lowCut", hz: 420, slope: 24 },
      { kind: "bell", hz: 900, db: -4, q: 1 },
      { kind: "highShelf", hz: 7500, db: 5 },
    ],
    attackDb: 3,
    lengthSec: 0.18,
    fadeSec: 0.1,
    peakDb: 0,
  },
  half: {
    mics: { oh: 0, snaremic: -6, mid: -10 },
    anchor: "oh",
    eq: [{ kind: "lowCut", hz: 420, slope: 24 }, { kind: "highShelf", hz: 7500, db: 4 }],
    lengthSec: 0.6,
    fadeSec: 0.35,
    peakDb: 0,
  },
  ride: {
    mics: { oh: 0, mid: -8 },
    anchor: "oh",
    roomDb: -12,
    eq: [{ kind: "lowCut", hz: 350, slope: 24 }, { kind: "bell", hz: 700, db: -4, q: 1 }, { kind: "highShelf", hz: 6500, db: 4 }],
    attackDb: 3,
    lengthSec: 1.6,
    fadeSec: 1.1,
    peakDb: 0,
  },
  crash: {
    mics: { oh: 0, mid: -9 },
    anchor: "oh",
    roomDb: -8,
    eq: [{ kind: "lowCut", hz: 260, slope: 24 }, { kind: "highShelf", hz: 8000, db: 2 }],
    lengthSec: 4.5,
    fadeSec: 3.6,
    peakDb: 0,
  },
};

export const onsetOf = (audio: Stereo, share = 0.12): number => {
  const mono = toMono(audio);
  const cell = 24;
  const level = new Float64Array(Math.floor(mono.length / cell));
  let top = 0;
  for (let index = 0; index < level.length; index += 1) {
    let high = 0;
    for (let near = 0; near < cell; near += 1) high = Math.max(high, Math.abs(mono[index * cell + near]!));
    level[index] = high;
    top = Math.max(top, high);
  }
  let first = 0;
  while (first < level.length && level[first]! < top * share) first += 1;
  const threshold = top * share;
  let place = Math.max(0, first - 1) * cell;
  while (place < mono.length && Math.abs(mono[place]!) < threshold * 0.5) place += 1;
  return place;
};

const lagOf = (anchor: Float32Array, other: Float32Array, start: number): { lag: number; sign: 1 | -1 } => {
  const window = 2400;
  const reach = 900;
  let lag = 0;
  let best = 0;
  for (let shift = -reach; shift <= reach; shift += 1) {
    let total = 0;
    for (let index = 0; index < window; index += 2) total += (anchor[start + index] ?? 0) * (other[start + index + shift] ?? 0);
    if (Math.abs(total) > Math.abs(best)) {
      best = total;
      lag = shift;
    }
  }
  return { lag, sign: best < 0 ? -1 : 1 };
};

const cook = (hit: KitHit): Stereo => {
  const recipe = RECIPES[hit.voice];
  if (recipe === undefined) throw new Error("レシピがありません: " + hit.voice);
  const load = (mic: Mic): Stereo => readAudio(rawPath({ source: "kit", path: kitPath(hit, mic) }));
  const anchor = load(recipe.anchor);
  const start = onsetOf(anchor);
  const lead = Math.round(0.0006 * SR);
  const length = Math.round(recipe.lengthSec * SR);
  const mix = stereo(length);
  const anchorMono = toMono(anchor);
  for (const [mic, gainDb] of Object.entries(recipe.mics) as Array<[Mic, number]>) {
    const audio = mic === recipe.anchor ? anchor : load(mic);
    const { lag, sign } = mic === recipe.anchor ? { lag: 0, sign: 1 as const } : lagOf(anchorMono, toMono(audio), start);
    mixInto(mix, audio, lead - start - lag, { gain: db(gainDb) * sign });
  }
  let audio: Stereo = recipe.eq === undefined ? mix : eq(mix, recipe.eq);
  if (recipe.attackDb !== undefined || recipe.sustainDb !== undefined) {
    audio = transient(audio, { attackDb: recipe.attackDb ?? 0, sustainDb: recipe.sustainDb ?? 0 });
  }
  audio = scale(audio, 1 / Math.max(1e-6, peakOf(audio)));
  if (recipe.driveDb !== undefined) audio = drive(audio, { shape: "tanh", gainDb: recipe.driveDb, trimDb: -1 });
  if (recipe.roomDb !== undefined) {
    const room = load("room");
    const squeezed = compress(scale(room, 1 / Math.max(1e-6, peakOf(room))), { thresholdDb: -24, ratio: 4, attackMs: 3, releaseMs: 90, makeupDb: 8 });
    const shaped = eq(squeezed, [{ kind: "lowCut", hz: hit.voice === "kick" ? 45 : 180, slope: 12 }]);
    mixInto(audio, shaped, lead - start - Math.round(0.002 * SR), { gain: db(recipe.roomDb) });
  }
  const cut = fade(audio, 0.0003, recipe.fadeSec);
  return scale(cut, db(recipe.peakDb) / Math.max(1e-6, peakOf(cut)));
};

const stored = new Map<string, Stereo>();

export const banked = (key: string, make: () => Stereo): Stereo => {
  const known = stored.get(key);
  if (known !== undefined) return known;
  const path = join(BANK, key + ".f32");
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeRaw(path, make());
  }
  const audio = readRaw(path);
  stored.set(key, audio);
  return audio;
};

export const kitShots = (voice: string): Shot[] => {
  const list = KIT.filter((hit) => hit.voice === voice);
  if (list.length === 0) throw new Error("キットにありません: " + voice);
  const top = Math.max(...list.map((hit) => hit.level));
  return list.map((hit) => ({ audio: banked("kit/" + hit.name, () => cook(hit)), level: hit.level / top }));
};
