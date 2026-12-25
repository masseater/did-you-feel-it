import {
  at,
  db,
  fade,
  fft,
  hann,
  lengthOf,
  mapStereo,
  mixInto,
  random,
  readAudio,
  sample,
  slice,
  SR,
  stereo,
  strike,
  sum,
  type Grid,
  type Hit,
  type HitOptions,
  type Note,
  type Stereo,
  svf,
} from "../../../common/src/index.ts";
import { existsSync } from "node:fs";
import type { Span } from "./form.ts";

export const ASSETS = new URL("../assets/", import.meta.url).pathname;

export const asset = (name: string): Stereo => sample(ASSETS + name + ".wav");

const opened = new Map<string, Stereo>();

export const field = (name: string): Stereo => {
  const known = opened.get(name);
  if (known !== undefined) return known;
  const path = ["flac", "mp3", "wav"].map((kind) => ASSETS + "field/" + name + "." + kind).find(existsSync);
  if (path === undefined) throw new Error("録音がありません: " + name);
  const audio = readAudio(path);
  opened.set(name, audio);
  return audio;
};

export const pieces = (source: Stereo, starts: readonly number[], lengthSec: number, options: { preMs?: number; fadeSec?: number } = {}): Stereo[] =>
  starts.map((start) => {
    const from = Math.max(0, Math.round((start - (options.preMs ?? 2) / 1000) * SR));
    return fade(slice(source, from, from + Math.round(lengthSec * SR)), 0.0008, options.fadeSec ?? lengthSec * 0.35);
  });

export const evened = (pool: readonly Stereo[], peakDb = -3): Stereo[] =>
  pool.map((audio) => {
    let peak = 1e-9;
    for (const channel of [audio.left, audio.right]) for (const value of channel) peak = Math.max(peak, Math.abs(value));
    return mapStereo(audio, (channel) => channel.map((value) => (value * db(peakDb)) / peak));
  });

export const aligned = (pool: readonly Stereo[], keepMs = 1.2, thresholdDb = -14): Stereo[] =>
  pool.map((audio) => {
    let peak = 1e-9;
    for (const value of audio.left) peak = Math.max(peak, Math.abs(value));
    const limit = peak * db(thresholdDb);
    let start = 0;
    while (start < audio.left.length && Math.abs(audio.left[start]!) < limit) start += 1;
    return fade(slice(audio, Math.max(0, start - Math.round((keepMs / 1000) * SR))), 0.0008, 0);
  });

export const onsetMs = (audio: Stereo, searchMs = 90): number => {
  const hop = 24;
  const lead = 480;
  const read = (index: number): number => ((audio.left[index] ?? 0) + (audio.right[index] ?? 0)) / 2;
  const energy = Array.from({ length: Math.ceil((searchMs * 48 + lead) / hop) }, (_, cell) => {
    let total = 1e-12;
    for (let index = 0; index < hop * 2; index += 1) total += read(cell * hop + index - lead) ** 2;
    return Math.sqrt(total);
  });
  let best = 2;
  let rise = 0;
  for (let cell = 2; cell < energy.length; cell += 1) {
    const change = energy[cell]! - energy[cell - 2]!;
    if (change > rise) {
      rise = change;
      best = cell;
    }
  }
  return ((best - 1) * hop - lead) / 48;
};

export const tight = (audio: Stereo, keepMs = 1.5): Stereo =>
  fade(slice(audio, Math.max(0, Math.round((onsetMs(audio) - keepMs) * 48))), 0.0008, 0);

export const holed = <T extends { step: number }>(events: readonly T[], bars: readonly number[]): T[] =>
  events.filter((event) => !bars.includes(Math.floor(event.step / 16)) || event.step % 16 < 1.5 || event.step % 16 >= 4);

export const rested = <T extends { step: number; len?: number }>(events: readonly T[], spans: readonly Span[]): T[] =>
  events.flatMap((event) => {
    const end = event.step + (event.len ?? 0);
    const span = spans.find(([from, to]) => event.step < to - 0.5 && (event.step >= from - 0.5 || end > from));
    if (span === undefined) return [event];
    return event.step >= span[0] - 0.5 ? [] : [{ ...event, len: span[0] - event.step }];
  });

export const closed = (grid: Grid, spans: readonly Span[], fadeSec = 0.03): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  const soft = Math.round(fadeSec * SR);
  for (const [from, to] of spans) {
    const start = grid.sample(from);
    const end = grid.sample(to);
    for (let index = start; index < Math.min(end, out.length); index += 1) out[index] = Math.max(0, 1 - (index - start) / soft, 1 - (end - index) / 96);
  }
  return out;
};

export const parted = (audio: Stereo, depth: Float32Array, centreHz = 2000, q = 0.62, kind: "band" | "high" = "band"): Stereo => {
  const band = svf(audio, kind, centreHz, q);
  const shape = (channel: Float32Array, middle: Float32Array): Float32Array => channel.map((value, index) => value + middle[index]! * ((depth[index] ?? 1) - 1));
  return { ...audio, left: shape(audio.left, band.left), right: shape(audio.right, band.right) };
};

const rubs = (note: Note, others: readonly Note[]): boolean =>
  others.some(
    (other) =>
      Math.min(note.step + note.len, other.step + other.len) - Math.max(note.step, other.step) > 0.5 &&
      Math.round(Math.abs(note.midi - other.midi)) % 12 === 1,
  );

export const clearOf = (events: readonly Note[], others: readonly Note[]): Note[] => events.filter((note) => !rubs(note, others));

export const lifted = (events: readonly Note[], others: readonly Note[], lifts: (note: Note) => readonly number[]): Note[] =>
  events.flatMap((note) => {
    const moved = lifts(note)
      .map((lift) => ({ ...note, midi: note.midi + lift }))
      .find((candidate) => !rubs(candidate, others));
    return moved === undefined ? [] : [moved];
  });

export const dip = (grid: Grid, notes: readonly Note[], depthDb: number): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  const floor = db(-Math.abs(depthDb));
  const attack = Math.round(0.03 * SR);
  const release = Math.round(0.16 * SR);
  const spans: Array<[from: number, to: number]> = [];
  for (const note of notes.toSorted((first, second) => first.step - second.step)) {
    const from = grid.sample(note.step);
    const to = grid.sample(note.step + note.len);
    const last = spans.at(-1);
    if (last !== undefined && from - last[1] < 0.2 * SR) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
  }
  for (const [from, to] of spans) {
    for (let index = Math.max(0, from - attack); index < Math.min(out.length, to + release); index += 1) {
      const depth = index < from ? (index - from + attack) / attack : index < to ? 1 : 1 - (index - to) / release;
      out[index] = Math.min(out[index]!, 1 + (floor - 1) * depth);
    }
  }
  return out;
};

const FRAME = 1024;
export const OPENING_HOP = 256;
const BANDS = Array.from({ length: 19 }, (_, index) => 250 * 2 ** (index / 3.4));
export type Opening = ReadonlyArray<{ hz: number; depth: Float32Array }>;

export const openingOf = (key: Float32Array): Opening => {
  const window = hann(FRAME);
  const frames = Math.ceil(key.length / OPENING_HOP) + 1;
  const levels = BANDS.map(() => new Float32Array(frames).fill(-120));
  const real = new Float64Array(FRAME);
  const imaginary = new Float64Array(FRAME);
  for (let frame = 0; frame < frames; frame += 1) {
    for (let index = 0; index < FRAME; index += 1) {
      real[index] = (key[frame * OPENING_HOP - FRAME / 2 + index] ?? 0) * window[index]!;
      imaginary[index] = 0;
    }
    if (real.every((value) => value === 0)) continue;
    fft(real, imaginary);
    BANDS.forEach((centre, band) => {
      const from = (centre * 2 ** (-0.5 / 3.4) * FRAME) / SR;
      const to = (centre * 2 ** (0.5 / 3.4) * FRAME) / SR;
      let total = 0;
      for (let bin = Math.floor(from); bin <= Math.ceil(to); bin += 1) {
        total += Math.max(0, Math.min(bin + 0.5, to) - Math.max(bin - 0.5, from)) * (real[bin]! ** 2 + imaginary[bin]! ** 2);
      }
      levels[band]![frame] = 10 * Math.log10(total + 1e-12);
    });
  }
  return levels.map((level, band) => {
    const sounding = level.filter((value) => value > -60).toSorted();
    const loud = sounding[Math.floor(sounding.length * 0.88)] ?? 0;
    const open = level.map((value) => Math.min(1, Math.max(0, (value - loud + 14) / 11)));
    let held = 0;
    const depth = open.map((value, frame) => {
      const ahead = Math.max(value, open[frame + 1] ?? 0, open[frame + 2] ?? 0);
      held += (ahead - held) * (ahead > held ? 0.7 : 0.12);
      return held;
    });
    return { hz: BANDS[band]!, depth };
  });
};

export const openingIn = (grid: Grid, whole: Opening): Opening => {
  const shift = Math.round(-grid.sample(0) / OPENING_HOP);
  const frames = Math.ceil(grid.length / OPENING_HOP) + 1;
  return whole.map(({ hz, depth }) => ({ hz, depth: Float32Array.from({ length: frames }, (_, frame) => depth[frame + shift] ?? 0) }));
};

export const roomFor = (audio: Stereo, opening: Opening, depthDb: number, lowHz = 250, highHz = 12000): Stereo => {
  const window = hann(FRAME);
  const half = FRAME / 2;
  const places = Array.from({ length: half + 1 }, (_, bin) => {
    const hz = Math.max(1, (bin * SR) / FRAME);
    const near = Math.min(opening.length - 1.001, Math.max(0, 3.4 * Math.log2(hz / opening[0]!.hz)));
    const inside = Math.min(1, Math.max(0, 1 + 3.4 * Math.log2(hz / lowHz))) * Math.min(1, Math.max(0, 1 + 3.4 * Math.log2(highHz / hz)));
    return { band: Math.floor(near), part: near - Math.floor(near), inside };
  });
  const out = stereo(audio.left.length);
  const real = new Float64Array(FRAME);
  const imaginary = new Float64Array(FRAME);
  for (let frame = 0; frame < opening[0]!.depth.length; frame += 1) {
    const start = frame * OPENING_HOP - half;
    for (let index = 0; index < FRAME; index += 1) {
      const left = audio.left[start + index] ?? 0;
      const right = audio.right[start + index] ?? 0;
      real[index] = 0.5 * (left + right) * window[index]!;
      imaginary[index] = 0.5 * (left - right) * window[index]!;
    }
    if (opening.some(({ depth }) => depth[frame]! > 0.001)) {
      fft(real, imaginary);
      places.forEach(({ band, part, inside }, bin) => {
        const middle = db(-depthDb * inside * (opening[band]!.depth[frame]! * (1 - part) + opening[band + 1]!.depth[frame]! * part));
        const same = 0.5 * (middle + 1);
        const other = 0.5 * (middle - 1);
        const pair = (FRAME - bin) % FRAME;
        const [real1, imaginary1, real2, imaginary2] = [real[bin]!, imaginary[bin]!, real[pair]!, imaginary[pair]!];
        real[bin] = real1 * same + real2 * other;
        imaginary[bin] = imaginary1 * same - imaginary2 * other;
        real[pair] = real2 * same + real1 * other;
        imaginary[pair] = imaginary2 * same - imaginary1 * other;
      });
      fft(real, imaginary, true);
    }
    for (let index = Math.max(0, -start); index < FRAME && start + index < out.left.length; index += 1) {
      const share = window[index]! / 1.5;
      out.left[start + index]! += (real[index]! + imaginary[index]!) * share;
      out.right[start + index]! += (real[index]! - imaginary[index]!) * share;
    }
  }
  return out;
};

export const byLevel = (
  grid: Grid,
  events: readonly Hit[],
  layers: readonly Stereo[],
  options: HitOptions & { steps?: readonly number[] } = {},
): Stereo => {
  const { steps, ...rest } = options;
  const edges = steps ?? layers.map((_, index) => (index + 1) / layers.length);
  const groups = layers.map((_, index) =>
    events.filter((hit) => {
      const place = edges.findIndex((edge) => hit.vel <= edge + 1e-6);
      return (place < 0 ? layers.length - 1 : place) === index;
    }),
  );
  return sum(...groups.map((group, index) => strike(grid, group, layers[index]!, rest)));
};

export const inTurn = (
  grid: Grid,
  events: readonly Hit[],
  pool: readonly Stereo[],
  seed: string,
  options: HitOptions = {},
): Stereo => {
  const source = random(seed);
  let last = -1;
  const chosen = events.map(() => {
    let next = source.int(0, pool.length - 1);
    if (next === last && pool.length > 1) next = (next + 1) % pool.length;
    last = next;
    return next;
  });
  return sum(...pool.map((audio, index) => strike(grid, events.filter((_, place) => chosen[place] === index), audio, options)));
};

export const lay = (grid: Grid, spots: ReadonlyArray<{ step: number; audio: Stereo; gainDb?: number; pan?: number }>): Stereo => {
  const out = stereo(grid.length);
  for (const spot of spots) mixInto(out, spot.audio, grid.sample(spot.step), { gain: db(spot.gainDb ?? 0), pan: spot.pan ?? 0 });
  return out;
};

export const excerpt = (source: Stereo, fromSec: number, lengthSec: number, fadeIn = 0.02, fadeOut = 0.05): Stereo =>
  fade(slice(source, Math.round(fromSec * SR), Math.round((fromSec + lengthSec) * SR)), fadeIn, fadeOut);

export const levelled = (audio: Stereo, rmsDb: number): Stereo => {
  let power = 0;
  const count = lengthOf(audio);
  for (let index = 0; index < count; index += 1) power += (audio.left[index]! ** 2 + audio.right[index]! ** 2) / 2;
  const gain = db(rmsDb) / Math.sqrt(power / Math.max(1, count) + 1e-15);
  return mapStereo(audio, (channel) => channel.map((value) => value * gain));
};

export const everyBar = (from: number, to: number, keep: (bar: number) => boolean = () => true): number[] =>
  Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index).filter(keep);

export const spot = (bar: number, step = 0): number => at(bar, step);
