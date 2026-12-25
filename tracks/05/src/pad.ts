import {
  chorus,
  db,
  drive,
  duck,
  eq,
  fade,
  hz,
  lowpass,
  mixInto,
  normalize,
  pitched,
  random,
  scale,
  SR,
  stereo,
  sum,
  tableFromHarmonics,
  toStereo,
  unison,
  width,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { kicks, snares } from "./drums.ts";
import { ride, rideDb, type Move } from "./motion.ts";
import { glassNotes, padNotes } from "./music.ts";
import { asset, passNamed } from "./plan.ts";
import { breathing } from "./pressure.ts";

const VIOLINS = [55, 57, 59, 62, 66, 69, 72, 76, 79, 83, 86] as const;
const VIOLAS = [48, 50, 52, 55, 59, 62, 65, 69, 72, 76, 79, 83, 86] as const;
const BOWED = [57, 64, 67, 74, 81, 88] as const;

const closest = (list: readonly number[], midi: number): number =>
  list.reduce((best, item) => (Math.abs(item - midi) < Math.abs(best - midi) ? item : best));

const kept = new Map<string, Stereo>();
const bowedAt = (name: string, zones: readonly number[], midi: number, cents: number): Stereo => {
  const zone = closest(zones, midi);
  const key = name + "/" + String(midi) + "/" + String(cents);
  const known = kept.get(key);
  if (known !== undefined) return known;
  const made = normalize(pitched(asset(name + "_" + String(zone) + ".flac"), midi - zone + cents / 100));
  kept.set(key, made);
  return made;
};

const placed = (
  grid: Grid,
  notes: readonly Note[],
  options: { attackSec: number; releaseSec: number; skipSec: number },
  source: (note: Note) => Stereo,
  pan: (note: Note, index: number) => number,
): Stereo => {
  const out = stereo(grid.length);
  notes.forEach((note, index) => {
    const start = grid.sample(note.step);
    if (start > grid.length || start < -8 * SR) return;
    const audio = source(note);
    const skip = Math.round(options.skipSec * SR);
    const frames = Math.min(audio.left.length - skip, Math.round((grid.sec(note.len) + options.releaseSec) * SR));
    const piece = fade(
      { left: audio.left.slice(skip, skip + frames), right: audio.right.slice(skip, skip + frames) },
      options.attackSec,
      options.releaseSec,
    );
    mixInto(out, piece, start, { gain: note.vel, pan: pan(note, index) });
  });
  return out;
};

const spread = (note: Note): number => ((note.midi * 7) % 12) / 11 - 0.5;

export const renderStrings = (grid: Grid): Stereo => {
  const shape = { attackSec: 0.32, releaseSec: 0.7, skipSec: 0.06 };
  const violins = placed(grid, padNotes, shape, (note) => bowedAt("strings/violins", VIOLINS, note.midi + (note.midi < 55 ? 12 : 0), 4), (note) => spread(note) * 0.9 - 0.15);
  const violas = placed(grid, padNotes, shape, (note) => bowedAt("strings/violas", VIOLAS, note.midi, -4), (note) => spread(note) * -0.9 + 0.15);
  return scale(sum(scale(violins, 0.5), scale(violas, 0.62)), db(-6));
};

const WARM = tableFromHarmonics((harmonic) => (harmonic > 40 ? 0 : harmonic ** -1.15));

export const renderHaze = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const source = random("05/haze");
  for (const note of padNotes) {
    const start = grid.sample(note.step);
    if (start > grid.length || start < -8 * SR) continue;
    const held = grid.sec(note.len);
    const length = Math.round((held + 0.9) * SR);
    const voice = fade(unison(WARM, hz(note.midi), length, { voices: 4, cents: 11, spread: 0.9, seed: String(source.next()) }), 0.45, 0.85);
    mixInto(out, voice, start, { gain: note.vel * 0.16 });
  }
  const air = breathing(grid);
  const cutoff = ride(grid, [
    [0, 420],
    [16 * 16, 760],
    [passNamed("A1").bar * 16 - 1, 2400],
    [passNamed("A1").bar * 16, 900],
    [passNamed("A2").bar * 16, 1300],
    [passNamed("B2").bar * 16, 900],
    [passNamed("A3").bar * 16 - 1, 3000],
    [passNamed("A3").bar * 16, 800],
    [passNamed("A4").bar * 16, 1300],
    [passNamed("A4").bar * 16 + 24 * 16, 500],
  ], "log");
  for (let index = 0; index < cutoff.length; index += 1) cutoff[index]! *= 2 ** (air[index]! * 0.8);
  return chorus(lowpass(out, cutoff, 12), { depthMs: 4, rateHz: 0.23, voices: 3, mix: 0.45 });
};

const GLASS: readonly Move[] = [
  [0, -8],
  [16 * 16, -8],
  [19 * 16, -20],
  [23 * 16, -11],
  [24 * 16, -10],
  [40 * 16, -8],
  [48 * 16, -10],
  [64 * 16, -5],
  [96 * 16, -4],
  [102 * 16, -12],
  [104 * 16, -14],
  [144 * 16, -7],
  [164 * 16, -7],
];

export const renderGlass = (grid: Grid): Stereo => {
  const vibes = placed(grid, glassNotes, { attackSec: 0.7, releaseSec: 1.1, skipSec: 1 }, (note) => bowedAt("chimes/bowed", BOWED, note.midi, 0), (note, index) => (index % 2 === 0 ? -0.6 : 0.6));
  return scale(vibes, rideDb(grid, GLASS));
};

export const padBus = (audio: Stereo, grid: Grid): Stereo => {
  const cleaned = eq(audio, [
    { kind: "lowCut", hz: 185, slope: 24 },
    { kind: "bell", hz: 380, db: -2, q: 0.8 },
    { kind: "bell", hz: 2600, db: -1.5, q: 0.8 },
    { kind: "highShelf", hz: 6500, db: 1.5 },
  ]);
  const under = duck(grid, kicks, { depthDb: 2.5, attackMs: 3, holdMs: 30, releaseMs: 120 });
  const over = duck(grid, snares, { depthDb: 4, attackMs: 3, holdMs: 35, releaseMs: 130 });
  for (let index = 0; index < under.length; index += 1) under[index]! *= over[index]!;
  return width(scale(toStereo(drive(cleaned, { shape: "soft", gainDb: 1.5, trimDb: -1 })), under), 1.15);
};
