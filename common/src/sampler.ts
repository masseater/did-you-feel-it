import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db, fade, lengthOf, mapStereo, mixInto, peakOf, random, scale, SR, stereo, toStereo, type Stereo } from "./core.ts";
import type { Grid, Hit, Note } from "./score.ts";
import { readAudio } from "./wav.ts";

export const SAMPLES = fileURLToPath(new URL("../samples/", import.meta.url));
export const VOICE = fileURLToPath(new URL("../voice/", import.meta.url));

const loaded = new Map<string, Stereo>();

export const sample = (path: string): Stereo => {
  const file = path.startsWith("/") ? path : SAMPLES + path;
  const known = loaded.get(file);
  if (known !== undefined) return known;
  if (!existsSync(file)) throw new Error("サンプルがありません: " + file);
  const audio = readAudio(file);
  loaded.set(file, audio);
  return audio;
};

export const voiceLine = (name: string): Stereo => sample(VOICE + name + ".wav");

const REACH = 16;
const TABLE_STEPS = 512;
const kernels = new Map<number, Float32Array>();

const kernelFor = (cutoff: number): Float32Array => {
  const key = Math.round(cutoff * 64) / 64;
  const known = kernels.get(key);
  if (known !== undefined) return known;
  const table = new Float32Array((REACH * 2 + 1) * TABLE_STEPS + 1);
  for (let index = 0; index < table.length; index += 1) {
    const distance = index / TABLE_STEPS - REACH;
    const ideal = distance === 0 ? key : Math.sin(Math.PI * distance * key) / (Math.PI * distance);
    const span = Math.min(1, Math.abs(distance) / REACH);
    table[index] = ideal * (0.42 + 0.5 * Math.cos(Math.PI * span) + 0.08 * Math.cos(2 * Math.PI * span));
  }
  kernels.set(key, table);
  return table;
};

export const varispeed = <T extends Float32Array | Stereo>(source: T, rate: number | Float32Array): T => {
  const read = (channel: Float32Array): Float32Array => {
    const constant = typeof rate === "number";
    const length = constant ? Math.max(1, Math.floor(channel.length / rate)) : rate.length;
    const out = new Float32Array(length);
    let position = 0;
    for (let index = 0; index < length; index += 1) {
      const speed = constant ? rate : rate[index]!;
      if (constant) position = index * rate;
      const table = kernelFor(Math.min(1, 1 / Math.max(0.05, Math.abs(speed))));
      const whole = Math.floor(position);
      const part = position - whole;
      let value = 0;
      for (let tap = -REACH + 1; tap <= REACH; tap += 1) {
        const at = whole + tap;
        if (at < 0 || at >= channel.length) continue;
        value += channel[at]! * table[Math.round((tap - part + REACH) * TABLE_STEPS)]!;
      }
      out[index] = value;
      if (!constant) position += speed;
    }
    return out;
  };
  return (source instanceof Float32Array ? read(source) : mapStereo(source, read)) as T;
};

export const pitched = <T extends Float32Array | Stereo>(source: T, semitones: number): T =>
  semitones === 0 ? source : varispeed(source, 2 ** (semitones / 12));

export type HitOptions = {
  pitch?: number | ((hit: Hit, index: number) => number);
  pan?: number | ((hit: Hit, index: number) => number);
  maxSec?: number;
  choke?: boolean;
  velocityDb?: number;
  fadeSec?: number;
  offsetMs?: number;
};

const valueOf = (value: number | ((hit: Hit, index: number) => number) | undefined, hit: Hit, index: number): number =>
  value === undefined ? 0 : typeof value === "number" ? value : value(hit, index);

export const strike = (
  grid: Grid,
  events: readonly Hit[],
  source: Stereo | readonly Stereo[],
  options: HitOptions = {},
): Stereo => {
  const out = stereo(grid.length);
  const pool = Array.isArray(source) ? (source as readonly Stereo[]) : [source as Stereo];
  const choice = random("strike");
  const shaped = new Map<string, Stereo>();
  const ordered = events.toSorted((first, second) => first.step - second.step);
  const range = options.velocityDb ?? 24;
  ordered.forEach((hit, index) => {
    const pick = pool.length === 1 ? 0 : choice.int(0, pool.length - 1);
    const semitones = valueOf(options.pitch, hit, index);
    const next = ordered[index + 1];
    const free = next === undefined || options.choke !== true ? Number.POSITIVE_INFINITY : grid.sec(next.step - hit.step);
    const limitSec = Math.min(options.maxSec ?? Number.POSITIVE_INFINITY, free);
    const key = [pick, semitones.toFixed(3), limitSec.toFixed(4)].join("/");
    let audio = shaped.get(key);
    if (audio === undefined) {
      const tuned = pitched(pool[pick]!, semitones);
      const frames = Math.min(lengthOf(tuned), Number.isFinite(limitSec) ? Math.round(limitSec * SR) : lengthOf(tuned));
      audio =
        frames < lengthOf(tuned)
          ? fade({ left: tuned.left.slice(0, frames), right: tuned.right.slice(0, frames) }, 0, options.fadeSec ?? 0.004)
          : tuned;
      shaped.set(key, audio);
    }
    const start = grid.sample(hit.step) - Math.round(((options.offsetMs ?? 0) / 1000) * SR);
    mixInto(out, audio, start, { gain: db((Math.min(1, hit.vel) - 1) * range), pan: valueOf(options.pan, hit, index) });
  });
  return out;
};

export type Zone = { midi: number; audio: Stereo };

export const playZones = (
  grid: Grid,
  notes: readonly Note[],
  zones: readonly Zone[],
  options: { releaseSec?: number; attackSec?: number; pan?: (note: Note, index: number) => number; velocityDb?: number } = {},
): Stereo => {
  const out = stereo(grid.length);
  const range = options.velocityDb ?? 24;
  const release = options.releaseSec ?? 0.12;
  notes.forEach((note, index) => {
    const zone = zones.reduce((best, item) =>
      Math.abs(item.midi - note.midi) < Math.abs(best.midi - note.midi) ? item : best,
    );
    const tuned = pitched(zone.audio, note.midi - zone.midi);
    const frames = Math.min(lengthOf(tuned), Math.round((grid.sec(note.len) + release) * SR));
    const cut = fade(
      { left: tuned.left.slice(0, frames), right: tuned.right.slice(0, frames) },
      options.attackSec ?? 0.001,
      release,
    );
    mixInto(out, cut, grid.sample(note.step), {
      gain: db((Math.min(1, note.vel) - 1) * range),
      pan: options.pan?.(note, index) ?? 0,
    });
  });
  return out;
};

export const trimStart = (source: Stereo, thresholdDb = -40, keepMs = 0.5): Stereo => {
  const threshold = peakOf(source) * db(thresholdDb);
  let start = 0;
  while (
    start < source.left.length &&
    Math.abs(source.left[start]!) < threshold &&
    Math.abs(source.right[start]!) < threshold
  ) {
    start += 1;
  }
  const from = Math.max(0, start - Math.round((keepMs / 1000) * SR));
  return { left: source.left.slice(from), right: source.right.slice(from) };
};

export const chop = (source: Stereo, steps: number, options: { fadeMs?: number } = {}): Stereo[] => {
  const size = source.left.length / steps;
  return Array.from({ length: steps }, (_, index) =>
    fade(
      {
        left: source.left.slice(Math.round(index * size), Math.round((index + 1) * size)),
        right: source.right.slice(Math.round(index * size), Math.round((index + 1) * size)),
      },
      0.0005,
      (options.fadeMs ?? 3) / 1000,
    ),
  );
};

export const layer = (...layers: ReadonlyArray<{ audio: Stereo | Float32Array; gainDb?: number; delayMs?: number }>): Stereo => {
  const length = Math.max(
    ...layers.map((item) => lengthOf(item.audio) + Math.round(((item.delayMs ?? 0) / 1000) * SR)),
  );
  const out = stereo(length);
  for (const item of layers) {
    mixInto(out, toStereo(item.audio), Math.round(((item.delayMs ?? 0) / 1000) * SR), { gain: db(item.gainDb ?? 0) });
  }
  return out;
};

export const loopTo = (source: Stereo, length: number, crossfadeSec = 0.05): Stereo => {
  const overlap = Math.min(Math.round(crossfadeSec * SR), Math.floor(source.left.length / 3));
  const out = stereo(length);
  const piece = fade(source, overlap / SR, overlap / SR);
  for (let start = -overlap; start < length; start += source.left.length - overlap) mixInto(out, piece, start);
  return out;
};

export const gained = (source: Stereo, gainDb: number): Stereo => scale(source, db(gainDb));
