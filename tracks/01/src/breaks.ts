import {
  db,
  eq,
  fade,
  peakOf,
  readAudio,
  scale,
  slice,
  SR,
  toMono,
  varispeed,
  type EqMove,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import { banked } from "./kit.ts";
import { BPM } from "./theory.ts";

export const BREAKS = {
  amen: { file: "The_Winstons_-_Amen_Brother [2019-03-04 124550]", bars: 4 },
  think: { file: "Lyn_Collins_-_Think_(4) [2019-03-04 124551]", bars: 1 },
  funky: { file: "James_Brown_-_Funky_Drummer_(2) [2019-03-04 124553]", bars: 2 },
  eel: { file: "The_Bamboos_-_Eel_Oil [2019-03-04 124549]", bars: 2 },
} as const;

export type BreakName = keyof typeof BREAKS;

export type Onset = { at: number; strength: number; offMs: number };

const sources = new Map<BreakName, Stereo>();

export const breakSource = (name: BreakName): Stereo => {
  const known = sources.get(name);
  if (known !== undefined) return known;
  const raw = readAudio(rawPath({ source: "breaks", path: "sounds/" + BREAKS[name].file + ".wav" }));
  const audio = scale(raw, 1 / peakOf(raw));
  sources.set(name, audio);
  return audio;
};

export const breakTempo = (name: BreakName): number => (BREAKS[name].bars * 240 * SR) / breakSource(name).left.length;

const levels = (mono: Float32Array, cell: number): Float64Array => {
  const out = new Float64Array(Math.ceil(mono.length / cell));
  for (let index = 0; index < out.length; index += 1) {
    let power = 0;
    for (let near = 0; near < cell; near += 1) power += (mono[index * cell + near] ?? 0) ** 2;
    out[index] = Math.sqrt(power / cell);
  }
  return out;
};

const LATE: Record<BreakName, number> = { amen: 0.28, think: 0.12, funky: 0.12, eel: 0.03 };

const maps = new Map<BreakName, Array<Onset | undefined>>();

export const onsetsOf = (name: BreakName): Array<Onset | undefined> => {
  const known = maps.get(name);
  if (known !== undefined) return known;
  const audio = breakSource(name);
  const mono = toMono(eq(audio, [{ kind: "lowCut", hz: 45 }, { kind: "highShelf", hz: 3000, db: 6 }]));
  const cell = 48;
  const reach = 40;
  const level = levels(mono, cell);
  const mean = (from: number): number => ((level[from] ?? 0) + (level[from + 1] ?? 0) + (level[from + 2] ?? 0)) / 3;
  const rise = level.map((_, index) => (index < 3 ? mean(index) : mean(index) - mean(index - 3)));
  const count = BREAKS[name].bars * 16;
  const size = audio.left.length / count;
  const list: Array<Onset | undefined> = Array.from({ length: count });
  rise.forEach((value, index) => {
    if (value < 0.018) return;
    for (let near = Math.max(0, index - reach); near <= Math.min(rise.length - 1, index + reach); near += 1) if (rise[near]! > value) return;
    let place = Math.max(0, (index - 1) * cell);
    let high = 0;
    for (let near = place; near < Math.min(mono.length, place + 288); near += 1) high = Math.max(high, Math.abs(mono[near]!));
    while (place < mono.length - 1 && Math.abs(mono[place]!) < high * 0.2) place += 1;
    const position = place / size - LATE[name];
    const step = Math.max(0, Math.round(position));
    if (step >= count || Math.abs(position - step) > 0.45) return;
    const before = list[step];
    if (before === undefined || before.strength < value) list[step] = { at: place, strength: value, offMs: ((position - step) * size * 1000) / SR };
  });
  maps.set(name, list);
  return list;
};

export const breakRate = (name: BreakName): number => BPM / breakTempo(name);

export type SliceOptions = { rate?: number; steps?: number; eq?: readonly EqMove[]; fadeSec?: number; gainDb?: number };

export const breakSlice = (name: BreakName, step: number, options: SliceOptions = {}): Stereo => {
  const rate = options.rate ?? breakRate(name);
  const count = BREAKS[name].bars * 16;
  const steps = options.steps ?? 1;
  const key = ["slice", name, String(step), rate.toFixed(4), String(steps), JSON.stringify(options.eq ?? [])].join("_").replaceAll(/[^\w.-]/gu, "");
  return banked("break/" + key, () => {
    const source = breakSource(name);
    const onset = onsetsOf(name)[((step % count) + count) % count];
    if (onset === undefined) throw new Error("打点がありません: " + name + " " + String(step));
    const size = source.left.length / count;
    const lead = 20;
    const cut = slice(source, Math.max(0, onset.at - lead), Math.min(source.left.length, Math.round(onset.at + size * steps)));
    const moved = varispeed(cut, rate);
    const shaped = options.eq === undefined ? moved : eq(moved, options.eq);
    return scale(fade(shaped, 0.0004, options.fadeSec ?? 0.006), db(options.gainDb ?? 0));
  });
};
