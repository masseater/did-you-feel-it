import {
  fade,
  hz,
  midi,
  mixInto,
  db,
  rmsDb,
  playAsk,
  sample,
  scale,
  settle,
  settledGain,
  slice,
  SR,
  stereo,
  strongestHz,
  trimStart,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
  type Zone,
} from "../../../common/src/index.ts";
import { ASSETS } from "./sources.ts";

export type Rank = "principal" | "flute" | "reed";

const LABELS = [1, 2, 3, 4, 5, 6].flatMap((octave) => ["C", "D#", "F#", "A"].map((name) => name + String(octave)));
const TOP: Record<Rank, string> = { principal: "C6", flute: "C6", reed: "F#3" };
const SOUNDS_ABOVE: Record<Rank, number> = { principal: 12, flute: 12, reed: 0 };
const TRIM_DB: Record<Rank, number> = { principal: -16, flute: -14, reed: -16 };
const STEADY_DB = -20;

const heard = new Map<string, Zone>();

const zoneOf = (rank: Rank, label: string): Zone => {
  const key = rank + label;
  const ready = heard.get(key) ?? tuned(rank, label);
  heard.set(key, ready);
  return ready;
};

const tuned = (rank: Rank, label: string): Zone => {
  const recorded = sample(ASSETS + "organ/" + rank + "_" + label + ".flac");
  const oneSided = rank === "flute" ? { left: recorded.left, right: recorded.left } : recorded;
  const target = midi(label) + SOUNDS_ABOVE[rank];
  const sounded = strongestHz(oneSided, hz(target - 0.5), hz(target + 0.5), SR * 2, SR * 7);
  const inTune = varispeed(slice(trimStart(oneSided, TRIM_DB[rank], 4), 0, SR * 9), hz(target) / sounded);
  return { midi: target, audio: scale(inTune, db(STEADY_DB - rmsDb(inTune, SR, SR * 3))) };
};

export const ranks = (rank: Rank, low: number, high: number): Zone[] =>
  LABELS.filter((label) => midi(label) <= midi(TOP[rank]))
    .filter((label) => {
      const pitch = midi(label) + SOUNDS_ABOVE[rank];
      return pitch >= low - 2 && pitch <= high + 2;
    })
    .map((label) => zoneOf(rank, label));

export type PipeOptions = {
  above?: number;
  beatHz?: number;
  releaseSec?: number;
  attackSec?: number;
  velocityDb?: number;
  earlyMs?: number;
  pan?: number | ((note: Note, index: number) => number);
  settleDepth?: number;
};

const nearest = (zones: readonly Zone[], wanted: number): Zone =>
  zones.reduce((best, item) => (Math.abs(item.midi - wanted) < Math.abs(best.midi - wanted) ? item : best));

const shaken = (source: Stereo, rate: number, frames: number, depth: number): Stereo => {
  const move = settle(frames, { depth, delaySec: 0.05 });
  const rates = move.map((value) => rate * 2 ** (value / 12));
  return scale(varispeed(source, rates), settledGain(frames, { depthDb: 7, delaySec: 0.05 }));
};

export const pipes = (grid: Grid, notes: readonly Note[], zones: readonly Zone[], options: PipeOptions = {}): Stereo => {
  const out = stereo(grid.length);
  const release = options.releaseSec ?? 0.14;
  const range = options.velocityDb ?? 24;
  const early = Math.round(((options.earlyMs ?? 0) / 1000) * SR);
  const spoken = new Map<string, Stereo>();
  notes.forEach((note, index) => {
    const wanted = note.midi + (options.above ?? 0);
    const frames = Math.round((grid.sec(note.len) + release) * SR);
    const begins = grid.sample(note.step);
    if (begins >= grid.length || begins + frames <= 0) return;
    const zone = nearest(zones, wanted);
    const rate = (hz(wanted) + (options.beatHz ?? 0)) / hz(zone.midi);
    const settles = note.tag === "settle";
    const key = [zone.midi, rate.toFixed(6), frames, settles].join("/");
    let audio = spoken.get(key);
    if (audio === undefined) {
      const source = slice(zone.audio, 0, Math.ceil(frames * rate * 1.03) + 64);
      const sounded = settles ? shaken(source, rate, frames, options.settleDepth ?? 0.3) : slice(varispeed(source, rate), 0, frames);
      audio = fade(sounded, options.attackSec ?? 0.004, release);
      spoken.set(key, audio);
    }
    const place = typeof options.pan === "function" ? options.pan(note, index) : (options.pan ?? 0);
    mixInto(out, audio, grid.sample(note.step) - early, { gain: db((Math.min(1, note.vel) - 1) * range), pan: place });
  });
  return out;
};

export const asking = (grid: Grid, notes: readonly Note[], zones: readonly Zone[], options: { above?: number; beatHz?: number; pan?: number; releaseSec?: number } = {}): Stereo => {
  const release = options.releaseSec ?? 0.3;
  const near = notes.filter((note) => grid.sample(note.step + note.len) + SR > 0 && grid.sample(note.step) < grid.length);
  const spoken = playAsk(grid, near, release, ({ note, semitones, length }) => {
    const wanted = note.midi + (options.above ?? 0);
    const zone = nearest(zones, wanted);
    const rate = (hz(wanted) + (options.beatHz ?? 0)) / hz(zone.midi);
    return fade(varispeed(slice(zone.audio, 0, Math.ceil(length * rate * 1.05) + 64), semitones.map((value) => rate * 2 ** (value / 12))), 0.004, release);
  });
  const out = stereo(grid.length);
  mixInto(out, spoken, 0, { pan: options.pan ?? 0 });
  return out;
};
