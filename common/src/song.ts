import type { Random, Stereo } from "./core.ts";
import type { MasterOptions } from "./master.ts";
import type { Grid, Hit, Note, Section } from "./score.ts";

export type PartKind = "drum" | "note" | "voice" | "fx";

export type RenderContext = {
  name: string;
  grid: Grid;
  sections: readonly Section[];
  length: number;
  random: (seed: string) => Random;
};

export type Part = {
  stem: string;
  kind: PartKind;
  events?: ReadonlyArray<Hit | Note>;
  sounding?: number;
  midiKey?: number;
  render: (context: RenderContext) => Stereo | Float32Array;
};

export type Stem = {
  gain?: number;
  insert?: (audio: Stereo, context: RenderContext) => Stereo;
  sends?: Record<string, number>;
};

export type Return = {
  gain?: number;
  process: (audio: Stereo, context: RenderContext) => Stereo;
};

export type AllowedClash = { parts: readonly [string, string]; reason: string };

export type Song = {
  track: number;
  title: string;
  bpm: number;
  sections: readonly Section[];
  tailSec?: number;
  parts: Record<string, Part>;
  stems: Record<string, Stem>;
  returns?: Record<string, Return>;
  master: MasterOptions;
  allowedClashes?: readonly AllowedClash[];
};

export const defineSong = (song: Song): Song => {
  for (const [name, part] of Object.entries(song.parts)) {
    if (song.stems[part.stem] === undefined) {
      throw new Error("パート " + name + " の行き先のステムがありません: " + part.stem);
    }
  }
  for (const name of Object.keys(song.returns ?? {})) {
    if (song.stems[name] !== undefined) {
      throw new Error("ステムとリターンが同じ名前なので、パート別の音声の片方が消えます: " + name);
    }
  }
  for (const [name, stem] of Object.entries(song.stems)) {
    for (const target of Object.keys(stem.sends ?? {})) {
      if (song.returns?.[target] === undefined) {
        throw new Error("ステム " + name + " のセンド先がありません: " + target);
      }
    }
  }
  return song;
};
