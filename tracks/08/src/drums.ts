import { join } from "node:path";
import {
  clip,
  compress,
  cored,
  db,
  drive,
  eq,
  fade,
  highpass,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  random,
  sample,
  scale,
  SR,
  stereo,
  transient,
  varispeed,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS } from "./band.ts";

const tighten = (audio: Stereo, thresholdDb = -11): Stereo => {
  const size = 48;
  const level = Array.from({ length: Math.min(45, Math.floor(audio.left.length / size)) }, (_, cell) => {
    let total = 0;
    for (let index = cell * size; index < (cell + 1) * size; index += 1) total += audio.left[index]! ** 2 + audio.right[index]! ** 2;
    return Math.sqrt(total / (2 * size));
  });
  const wanted = Math.max(...level) * db(thresholdDb);
  const start = Math.max(0, level.findIndex((value) => value > wanted) * size - 24);
  return start === 0 ? audio : fade({ left: audio.left.slice(start), right: audio.right.slice(start) }, 0.0004, 0);
};

const get = (path: string): Stereo => tighten(sample(join(ASSETS, path + ".wav")));

const cut = (audio: Stereo, sec: number, tail = 0.4): Stereo =>
  fade({ left: audio.left.slice(0, Math.round(sec * SR)), right: audio.right.slice(0, Math.round(sec * SR)) }, 0, sec * tail);

export const punctual = (audio: Stereo): Stereo => {
  const hop = 24;
  const level = Array.from({ length: 60 }, (_, cell) => {
    let total = 0;
    for (let index = cell * hop; index < (cell + 2) * hop; index += 1) total += (audio.left[index] ?? 0) ** 2 + (audio.right[index] ?? 0) ** 2;
    return Math.sqrt(total);
  });
  const climbs = level.map((value, cell) => value - (level[cell - 2] ?? 0));
  const best = climbs.indexOf(Math.max(...climbs));
  const start = Math.max(0, (best - 3) * hop);
  return start === 0 ? audio : fade({ left: audio.left.slice(start), right: audio.right.slice(start) }, 0.0008, 0);
};

const from = (audio: Stereo, sec: number): Stereo => ({ left: audio.left.slice(Math.round(sec * SR)), right: audio.right.slice(Math.round(sec * SR)) });

const placed = (audio: Stereo, pan: number): Stereo => {
  const out = stereo(audio.left.length);
  mixInto(out, audio, 0, { pan });
  return out;
};

const swoop = (audio: Stereo, start: number, ms: number): Stereo => {
  const rate = new Float32Array(audio.left.length);
  for (let index = 0; index < rate.length; index += 1) rate[index] = 1 + (start - 1) * Math.exp(-index / ((ms / 1000) * SR));
  return varispeed(audio, rate);
};

const made = new Map<string, Stereo>();
const once = (name: string, make: () => Stereo): Stereo => {
  const known = made.get(name);
  if (known !== undefined) return known;
  const audio = make();
  made.set(name, audio);
  return audio;
};

export const kickSound = (): Stereo =>
  once("kick", () => {
    const body = swoop(pitched(lowpass(get("drum/drum-heavy-kick"), 3200, 12), -0.4), 2.7, 24);
    const weight = swoop(pitched(lowpass(get("drum/pearl-kick"), 320, 12), 3.4), 1.9, 24);
    const beater = highpass(get("drum/pacific-kick"), 480, 12);
    const wood = highpass(pitched(get("kit/Kick-4"), 2), 700, 12);
    const click = highpass(cut(get("drum/bd-haus"), 0.024), 1500, 12);
    const mixed = layer(
      { audio: normalize(body, 0) },
      { audio: normalize(weight, 0), gainDb: -5 },
      { audio: normalize(beater, 0), gainDb: -5 },
      { audio: normalize(wood, 0), gainDb: -8 },
      { audio: normalize(click, 0), gainDb: -5 },
    );
    const shaped = eq(transient(mixed, { attackDb: 3, sustainDb: -4 }), [
      { kind: "lowCut", hz: 42, slope: 24 },
      { kind: "bell", hz: 54, db: -4.5, q: 1 },
      { kind: "bell", hz: 92, db: 4, q: 0.9 },
      { kind: "bell", hz: 190, db: -2.5, q: 1 },
      { kind: "bell", hz: 360, db: -3, q: 1.1 },
      { kind: "bell", hz: 1500, db: 3, q: 0.8 },
      { kind: "bell", hz: 4200, db: 5, q: 0.7 },
    ]);
    return normalize(clip(normalize(cut(shaped, 0.15, 0.62), 5), { ceilingDb: 0, softness: 0.45 }), -1);
  });

export const snareSound = (night: 1 | 2): Stereo =>
  once("snare" + String(night), () => {
    const body = pitched(get("drum/drum-snare-hard"), 1.3);
    const crack = pitched(get("drum/pearl-rimshot"), night === 1 ? 1.5 : 0);
    const bright = highpass(get("drum/garage-snare"), 1800, 12);
    const wires = highpass(get(night === 1 ? "drum/millo-snare" : "drum/sn-generic"), night === 1 ? 2600 : 900, 12);
    const clap = highpass(get("drum/millo-clap"), 700, 12);
    const mixed = layer(
      { audio: body, gainDb: 0 },
      { audio: crack, gainDb: night === 1 ? -4 : -2 },
      { audio: placed(bright, -0.6), gainDb: -6 },
      { audio: placed(wires, 0.6), gainDb: night === 1 ? -9 : -7 },
      { audio: clap, gainDb: night === 1 ? -14 : -8, delayMs: 2 },
    );
    const shaped = eq(transient(highpass(mixed, 120, 24), { attackDb: 3, sustainDb: -1 }), [
      { kind: "bell", hz: 215, db: 0.5, q: 1.4 },
      { kind: "bell", hz: 480, db: -4, q: 1.1 },
      { kind: "bell", hz: 1700, db: 1.5, q: 1 },
      { kind: "highShelf", hz: 6000, db: 3 },
    ]);
    const touched = cored(normalize(cut(shaped, night === 1 ? 0.2 : 0.24, 0.6), -1), { hz: 220, mixDb: -8, take: night * 5 });
    return normalize(clip(normalize(touched, 6), { ceilingDb: 0, softness: 0.45 }), -1);
  });

type Voicing = { path: string; layers: number; gainDb: number; pan?: number; sec?: number; hp?: number; semitones?: number };

const KIT = {
  kick: { path: "kit/Kick", layers: 5, gainDb: -3, sec: 0.3 },
  snare: { path: "kit/SnareRim", layers: 5, gainDb: -4, pan: 0.05 },
  ghost: { path: "kit/Snare", layers: 5, gainDb: -8, pan: 0.05 },
  click: { path: "kit/RimClick", layers: 5, gainDb: -7, pan: 0.1 },
  closed: { path: "kit/HiHatClosed", layers: 5, gainDb: -11, pan: 0.32, hp: 400 },
  semi: { path: "kit/HiHatSemiopen", layers: 5, gainDb: -13, pan: 0.32, hp: 400, sec: 0.22 },
  open: { path: "kit/HiHatOpen", layers: 4, gainDb: -13, pan: 0.32, hp: 400, sec: 0.5 },
  ride: { path: "kit/RideBow", layers: 4, gainDb: -13, pan: -0.35, hp: 350 },
  bell: { path: "kit/RideBell", layers: 4, gainDb: -14, pan: -0.35, hp: 350 },
  crash: { path: "kit/Crash18", layers: 4, gainDb: -12, pan: -0.25, hp: 250 },
  splash: { path: "kit/Splash10", layers: 5, gainDb: -14, pan: 0.4, hp: 300 },
  high: { path: "kit/TomHigh", layers: 5, gainDb: -6, pan: 0.25 },
  middle: { path: "kit/TomMid", layers: 5, gainDb: -6, pan: -0.05 },
  low: { path: "kit/TomLow", layers: 5, gainDb: -5, pan: -0.3 },
  tambourine: { path: "kit/Tambourine", layers: 5, gainDb: -13, pan: -0.45, hp: 1500 },
} as const satisfies Record<string, Voicing>;
export type Piece = keyof typeof KIT;

export const piece = (name: Piece, layerIndex: number): Stereo =>
  once("kit/" + name + String(layerIndex), () => {
    const voicing: Voicing = KIT[name];
    let audio = get(voicing.path + "-" + String(layerIndex));
    if (voicing.sec !== undefined) audio = cut(audio, voicing.sec, 0.5);
    if (voicing.hp !== undefined) audio = highpass(audio, voicing.hp, 12);
    if (!["crash", "low", "ride", "bell"].includes(name)) audio = punctual(audio);
    return normalize(audio, -1);
  });

export const kit = (grid: Grid, hits: readonly Hit[], options: { fallback?: Piece } = {}): Stereo => {
  const out = stereo(grid.length);
  const loose = random("kit");
  for (const hit of hits) {
    const name = (hit.tag ?? options.fallback ?? "snare") as Piece;
    const voicing: Voicing = KIT[name];
    const place = Math.min(0.999, Math.max(0, hit.vel + loose.range(-0.04, 0.04))) * voicing.layers;
    mixInto(out, piece(name, Math.floor(place)), grid.sample(hit.step), {
      gain: db(voicing.gainDb + (hit.vel - 1) * 20 + loose.range(-0.7, 0.7)),
      pan: voicing.pan ?? 0,
    });
  }
  return out;
};

export const oneShots = (
  grid: Grid,
  hits: readonly Hit[],
  audio: Stereo | readonly Stereo[],
  options: { pan?: number; rangeDb?: number; drift?: number } = {},
): Stereo => {
  const out = stereo(grid.length);
  const loose = random("shots");
  const pool = Array.isArray(audio) ? (audio as readonly Stereo[]) : [audio as Stereo];
  hits.forEach((hit, index) => {
    const drift = options.drift ?? 0;
    const source = pool[index % pool.length]!;
    const body = drift === 0 ? source : pitched(source, Math.round(loose.range(-drift, drift) * 8) / 8);
    mixInto(out, body, grid.sample(hit.step), {
      gain: db((hit.vel - 1) * (options.rangeDb ?? 24) + loose.range(-0.3, 0.3)),
      pan: options.pan ?? 0,
    });
  });
  return out;
};

export const tightHat = (): Stereo[] =>
  ([["drum/drum-cymbal-closed", 0.5], ["drum/hat-cab", -0.45], ["drum/hat-metal", 0.2]] as const).map(([path, pan]) =>
    once(path, () => normalize(placed(cut(highpass(get(path), 3200, 24), 0.07, 0.7), pan), -1)),
  );

export const openHat = (): Stereo =>
  once("openHat", () => normalize(cut(highpass(layer({ audio: placed(get("drum/sabian-open"), -0.7) }, { audio: placed(get("drum/drum-cymbal-open"), 0.7), gainDb: -1 }), 2600, 24), 0.16, 0.7), -1));

export const rideHit = (): Stereo =>
  once("rideHit", () => normalize(cut(highpass(layer({ audio: placed(get("drum/paiste-ride"), -0.55) }, { audio: placed(get("drum/paiste-bell"), 0.5), gainDb: -7 }), 1900, 12), 0.42, 0.8), -1));

export const crashHit = (): Stereo =>
  once("crashHit", () => normalize(cut(highpass(layer({ audio: placed(get("drum/sabian-crash"), -0.5) }, { audio: placed(get("drum/drum-splash-hard"), 0.7), gainDb: -5 }), 600, 12), 2.4, 0.9), -1));

export const hands = (people: number, take: number): Stereo =>
  once("hands" + String(people) + "/" + String(take), () => {
    const loose = random("claps" + String(people === 26 ? take : people * 10 + take));
    const out = stereo(Math.round(0.3 * SR));
    for (let person = 0; person < people; person += 1) {
      const pair = person % 2 === 0 ? from(get("drum/hand-clap"), 0.0333) : get("drum/millo-clap");
      const source = pitched(pair, Math.round(loose.range(-3.5, 3.5) * 4) / 4);
      const distance = loose.next();
      mixInto(out, lowpass(source, 9000 - 6000 * distance, 12), Math.abs(loose.gauss()) * 0.007 * SR + distance * 0.008 * SR, {
        gain: db(-6 - 10 * distance),
        pan: loose.range(-1, 1),
      });
    }
    return normalize(fade(highpass(out, 350, 12), 0, 0.1), -1);
  });

export const nearClap = (): Stereo => once("nearClap", () => normalize(cut(highpass(from(get("drum/hand-clap"), 0.0333), 350, 12), 0.16, 0.7), -1));

export const clapHit = (): Stereo[] => [0, 1, 2].map((take) => hands(26, take));

export const glueKit = (audio: Stereo): Stereo =>
  eq(
    scale(compress(audio, { thresholdDb: -20, ratio: 4, attackMs: 8, releaseMs: 70, kneeDb: 6 }), db(6)),
    [{ kind: "bell", hz: 380, db: -2.5, q: 0.9 }, { kind: "highShelf", hz: 7500, db: 1.5 }],
  );

export const smash = (audio: Stereo): Stereo =>
  drive(compress(highpass(audio, 330, 24), { thresholdDb: -28, ratio: 8, attackMs: 3, releaseMs: 55, makeupDb: 11 }), {
    shape: "tube",
    gainDb: 5,
    trimDb: -4,
    oversample: 2,
  });
