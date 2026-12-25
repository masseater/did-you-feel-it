import { readFileSync } from "node:fs";
import type { Break, Shot } from "../samples/catalog.ts";
import { fade, lengthOf, mixInto, SR, stereo, type Stereo } from "./core.ts";
import { pitched, sample, SAMPLES } from "./sampler.ts";
import { at, type Grid, type Hit } from "./score.ts";

export type { Break, Shot } from "../samples/catalog.ts";
export type Range = readonly [low: number, high: number];

const table = <T>(name: string): T[] => JSON.parse(readFileSync(SAMPLES + name, "utf8")) as T[];

const inside = (value: number, range: Range | undefined): boolean =>
  range === undefined || (value >= range[0] && value <= range[1]);

export const findShots = (want: {
  kind: string;
  hz?: Range;
  tailSec?: Range;
  centroidHz?: Range;
  attackMs?: Range;
  peakDb?: Range;
  name?: string;
}): Shot[] =>
  table<Shot>("shots.json").filter(
    (row) =>
      row.kind === want.kind &&
      inside(row.hz, want.hz) &&
      inside(row.tailSec, want.tailSec) &&
      inside(row.centroidHz, want.centroidHz) &&
      inside(row.attackMs, want.attackMs) &&
      inside(row.peakDb, want.peakDb) &&
      (want.name === undefined || row.file.toLowerCase().includes(want.name.toLowerCase())),
  );

export const findBreaks = (want: { bpm?: Range; bars?: number; name?: string } = {}): Break[] =>
  table<Break>("breaks.json").filter(
    (row) =>
      inside(row.bpm, want.bpm) &&
      (want.bars === undefined || row.bars === want.bars) &&
      (want.name === undefined || row.file.toLowerCase().includes(want.name.toLowerCase())),
  );

export const sliceBreak = (row: Break): Stereo[] => {
  const audio = sample(row.file);
  return row.hits.map((hit, index) => {
    const next = row.hits[index + 1];
    const from = Math.max(0, Math.round(hit.sec * SR) - 24);
    const to = next === undefined ? lengthOf(audio) : Math.round(next.sec * SR) - 24;
    return fade({ left: audio.left.slice(from, to), right: audio.right.slice(from, to) }, 0.0004, 0.003);
  });
};

export const breakHits = (
  row: Break,
  options: { bar: number; times?: number; tightness?: number } = { bar: 0 },
): Array<Hit & { slice: number }> => {
  const tight = options.tightness ?? 0.7;
  return Array.from({ length: options.times ?? 1 }, (_, turn) =>
    row.hits.map((hit, slice) => ({
      step: at(options.bar + turn * row.bars) + hit.step + (Math.round(hit.step) - hit.step) * tight,
      vel: hit.vel,
      tag: hit.kind,
      free: tight < 1,
      slice,
    })),
  ).flat();
};

export const playBreak = (
  grid: Grid,
  row: Break,
  hits: ReadonlyArray<Hit & { slice: number }>,
  options: { semitones?: number; gain?: (hit: Hit & { slice: number }) => number } = {},
): Stereo => {
  const slices = sliceBreak(row).map((slice) => pitched(slice, options.semitones ?? 0));
  const out = stereo(grid.length);
  const ordered = hits.toSorted((first, second) => first.step - second.step);
  ordered.forEach((hit, index) => {
    const slice = slices[hit.slice];
    if (slice === undefined) throw new Error("ブレイクに " + String(hit.slice) + " 番の打点がありません: " + row.file);
    const next = ordered[index + 1];
    const room = next === undefined ? lengthOf(slice) : grid.sample(next.step) - grid.sample(hit.step) + 48;
    const frames = Math.min(lengthOf(slice), Math.max(96, room));
    const cut = frames < lengthOf(slice) ? fade({ left: slice.left.slice(0, frames), right: slice.right.slice(0, frames) }, 0, 0.002) : slice;
    mixInto(out, cut, grid.sample(hit.step) - 24, { gain: options.gain?.(hit) ?? 1 });
  });
  return out;
};
