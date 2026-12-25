import {
  db,
  eq,
  fade,
  highpass,
  lowpass,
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

export type Onset = { at: number; strength: number };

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
    if (before === undefined || before.strength < value) list[step] = { at: place, strength: value };
  });
  maps.set(name, list);
  return list;
};

const HOP = 12;
const WINDOW = 48;
const cells = (ms: number): number => Math.round((ms * SR) / 1000 / HOP);

const loudnessOf = (mono: Float32Array): Float64Array => {
  const out = Float64Array.from({ length: Math.floor(mono.length / HOP) }, (_, cell) => {
    let power = 1e-12;
    for (let index = cell * HOP; index < cell * HOP + WINDOW; index += 1) power += (mono[index] ?? 0) ** 2;
    return 10 * Math.log10(power / WINDOW);
  });
  const top = out.reduce((best, value) => Math.max(best, value), -200);
  return out.map((value) => value - top);
};

const highest = (level: Float64Array, from: number, to: number): number => {
  let best = -200;
  for (let index = Math.max(0, from); index < Math.min(level.length, to); index += 1) best = Math.max(best, level[index]!);
  return best;
};

type Rise = { cell: number; level: number };

const risesOf = (level: Float64Array): Rise[] => {
  const out: Rise[] = [];
  for (let place = cells(8) + 1; place < level.length - cells(3); place += 1) {
    const before = highest(level, place - cells(7), place - 1);
    const after = highest(level, place, place + cells(2.5));
    if (after < before + 6) continue;
    let cell = place;
    while (level[cell]! < before + 2.5) cell += 1;
    out.push({ cell, level: after });
    place = cell + cells(2);
  }
  return out;
};

type Band = { level: Float64Array; rises: Rise[] };

const bandsHeard = new Map<BreakName, Band[]>();

const bandsOf = (name: BreakName): Band[] => {
  const known = bandsHeard.get(name);
  if (known !== undefined) return known;
  const mono = toMono(breakSource(name));
  const bands = [highpass(mono, 1800, 24), lowpass(highpass(mono, 250, 24), 1500, 24)].map((band): Band => {
    const level = loudnessOf(band);
    return { level, rises: risesOf(level) };
  });
  bandsHeard.set(name, bands);
  return bands;
};

export type Head = { at: number; edge: number };

const HEARD_FROM = 190;

const PASSED: Partial<Record<BreakName, readonly number[]>> = { think: [1] };

const startOf = (name: BreakName, step: number, onset: Onset): number => {
  if (PASSED[name]?.includes(step) !== true) return onset.at;
  const later = bandsOf(name)[0]!.rises.find(({ cell }) => cell * HOP > onset.at + 0.02 * SR);
  if (later === undefined) throw new Error("次の打がありません: " + name + " " + String(step));
  return later.cell * HOP + HOP;
};

const bodyOf = (level: Float64Array, head: number): number => {
  const reach = head + cells(18);
  const full = highest(level, head, reach);
  let place = head;
  while (place < reach && level[place]! < full - 6) place += 1;
  return place - head <= cells(4) ? head : place;
};

const heads = new Map<BreakName, Array<Head | undefined>>();

export const headsOf = (name: BreakName): Array<Head | undefined> => {
  const known = heads.get(name);
  if (known !== undefined) return known;
  const bands = bandsOf(name);
  const heard = loudnessOf(highpass(toMono(breakSource(name)), HEARD_FROM, 24));
  const list = onsetsOf(name).map((onset, step): Head | undefined => {
    if (onset === undefined) return undefined;
    const start = startOf(name, step, onset);
    const old = Math.round(start / HOP);
    const mains = bands.map(({ level }) => highest(level, old - cells(2), old + cells(12)));
    const loudest = Math.max(...mains);
    const near = bands
      .flatMap(({ rises }, band) =>
        mains[band]! < loudest - 10 ? [] : rises.filter(({ cell, level }) => cell >= old - cells(30) && cell <= old + cells(5) && level >= mains[band]! - 14),
      )
      .toSorted((first, second) => second.cell - first.cell);
    let head = old;
    for (const { cell } of near) if (cell < head && head - cell <= cells(12)) head = cell;
    const edge = near.reduce((first, { cell }) => Math.min(first, cell), head);
    const body = bodyOf(heard, head);
    return { at: body === old ? start : body * HOP + HOP, edge: edge === old ? start : edge * HOP + HOP };
  });
  heads.set(name, list);
  return list;
};

export const breakRate = (name: BreakName): number => BPM / breakTempo(name);

const GUARD_MS = 30;
const APART = Math.round(0.001 * SR);

export const roomOf = (name: BreakName, step: number, steps: number, next: number, rate: number): number => {
  const list = headsOf(name);
  const from = list[step]!.at;
  const until = from + ((steps * 60 * SR) / BPM / 4) * rate;
  const after = list.slice(step + Math.max(1, Math.round(steps))).find((head) => head !== undefined);
  const target = Math.round((list[next] ?? list[step]!).at / HOP);
  const doubles = bandsOf(name).flatMap(({ level, rises }) => {
    const main = highest(level, target - cells(1), target + cells(12));
    return rises.filter((rise) => rise.level >= main - 20).map((rise) => rise.cell * HOP + HOP);
  });
  const early = doubles.filter((place) => place > from + cells(8) * HOP && place > until - (GUARD_MS / 1000) * SR * rate && place < until);
  return (Math.min(until + APART, after?.edge ?? breakSource(name).left.length, ...early) - APART - from) / rate;
};

export const LEAD = 20;

export type SliceOptions = { rate?: number; steps?: number; eq?: readonly EqMove[]; fadeSec?: number; gainDb?: number };

const sliceFrom = (label: string, name: BreakName, step: number, places: ReadonlyArray<{ at: number } | undefined>, options: SliceOptions): Stereo => {
  const rate = options.rate ?? breakRate(name);
  const steps = options.steps ?? 1;
  const key = [label, name, String(step), rate.toFixed(4), String(steps), JSON.stringify(options.eq ?? [])].join("_").replaceAll(/[^\w.-]/gu, "");
  return banked("break/" + key, () => {
    const source = breakSource(name);
    const place = places[step];
    if (place === undefined) throw new Error("打点がありません: " + name + " " + String(step));
    const size = source.left.length / places.length;
    const cut = slice(source, Math.max(0, place.at - LEAD), Math.min(source.left.length, Math.round(place.at + size * steps)));
    const moved = varispeed(cut, rate);
    const shaped = options.eq === undefined ? moved : eq(moved, options.eq);
    return scale(fade(shaped, 0.0004, options.fadeSec ?? 0.006), db(options.gainDb ?? 0));
  });
};

export const breakSlice = (name: BreakName, step: number, options: SliceOptions = {}): Stereo =>
  sliceFrom(PASSED[name]?.includes(step) === true ? "passed" : "body", name, step, headsOf(name), options);

export const breakLayer = (name: BreakName, step: number, options: SliceOptions = {}): Stereo => sliceFrom("slice", name, step, onsetsOf(name), options);
