import {
  drive,
  eq,
  highpass,
  ladder,
  mixInto,
  oscillate,
  phaser,
  pitchCurve,
  SAW,
  settle,
  sine,
  squash,
  SR,
  stereo,
  sum,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { readerOf, type Shade } from "./ring.ts";
import { shadeOf } from "./time.ts";

const COPIES = [-2, -1, 0, 1, 2] as const;
const PANS = [-0.7, 0.5, 0, -0.5, 0.7] as const;
const WEIGHTS = [0.8, 0.9, 1, 0.9, 0.8] as const;

export const gateOf = (grid: Grid, notes: readonly Note[], attackMs: number, releaseMs: number, gapMs = 0): Float32Array => {
  const out = new Float32Array(grid.length);
  const attack = Math.max(1, Math.round((attackMs / 1000) * SR));
  const release = Math.max(1, Math.round((releaseMs / 1000) * SR));
  const gap = Math.round((gapMs / 1000) * SR);
  for (const note of notes) {
    const start = grid.sample(note.step);
    const held = grid.sample(note.step + note.len) - start - release - gap;
    for (let index = 0; index < held + release; index += 1) {
      if (start + index >= out.length) break;
      const rise = Math.min(1, index / attack);
      const fall = index < held ? 1 : 1 - (index - held) / release;
      const level = Math.sin((rise * Math.PI) / 2) * fall * fall * (3 - 2 * fall) * note.vel;
      if (level > out[start + index]!) out[start + index] = level;
    }
  }
  return out;
};

const turnsOf = (grid: Grid, perBar: Shade, copy: number): Float32Array => {
  const out = new Float32Array(grid.length);
  const rate = readerOf(perBar);
  let turns = 0;
  let current = rate(grid.stepOf(0));
  for (let index = 0; index < out.length; index += 1) {
    if (index % 32 === 0) current = rate(grid.stepOf(index / SR));
    const value = turns * copy;
    out[index] = value - Math.floor(value);
    turns += current / (16 * grid.stepSec * SR);
    if (turns >= 64) turns -= 64;
  }
  return out;
};

const applyGate = (audio: Float32Array, gate: Float32Array): Float32Array => {
  for (let index = 0; index < audio.length; index += 1) audio[index]! *= gate[index]!;
  return audio;
};

const pitchOf = (grid: Grid, notes: readonly Note[], glideMs: number, depth: number): Float32Array => {
  const pitch = pitchCurve(notes, grid, 0, grid.length, glideMs);
  for (const note of notes) {
    if (note.tag !== "settle") continue;
    const start = grid.sample(note.step);
    const room = Math.min(pitch.length, grid.sample(note.step + note.len)) - start;
    if (start < 0 || room <= 0) continue;
    const move = settle(room, { depth, delaySec: 0.03 });
    for (let index = 0; index < move.length; index += 1) pitch[start + index]! *= 2 ** (move[index]! / 12);
  }
  return pitch;
};

export const SHAKE = 1.3;

export const deep = (grid: Grid, notes: readonly Note[], glideMs = 45): Float32Array => {
  const pitch = pitchOf(grid, notes, glideMs, SHAKE);
  const tone = applyGate(sine(pitch, grid.length), gateOf(grid, notes, 5, 28, 6));
  return drive(tone, { shape: "soft", gainDb: 2, trimDb: -1 });
};

export type ReeseOptions = {
  perBar: Shade;
  cutoff: Shade;
  driveDb: Shade;
  resonance?: number;
  notch?: Shade;
  squeeze?: number;
  glideMs?: number;
  lowCutHz?: number;
  pluck?: number;
};

const pluckOf = (grid: Grid, notes: readonly Note[], depth: number, decaySec: number): Float32Array => {
  const out = new Float32Array(grid.length);
  for (const note of notes) {
    const start = grid.sample(note.step);
    const end = Math.min(out.length, grid.sample(note.step + note.len));
    for (let index = Math.max(0, start); index < end; index += 1) out[index] = depth * Math.exp(-(index - start) / (decaySec * SR));
  }
  return out;
};

export const reese = (grid: Grid, notes: readonly Note[], options: ReeseOptions): Stereo => {
  const pitch = pitchOf(grid, notes, options.glideMs ?? 45, SHAKE);
  const raw = stereo(grid.length);
  COPIES.forEach((copy, index) => {
    const audio = oscillate(SAW, pitch, grid.length, copy === 0 ? {} : { phaseMod: turnsOf(grid, options.perBar, copy) });
    mixInto(raw, audio, 0, { gain: (WEIGHTS[index] ?? 1) * 0.34, pan: PANS[index] ?? 0 });
  });
  const gate = gateOf(grid, notes, 4, 34, 8);
  const gated = { left: applyGate(raw.left, gate), right: applyGate(raw.right, gate) };
  const pluck = pluckOf(grid, notes, options.pluck ?? 1.2, 0.09);
  const cutoff = shadeOf(grid, options.cutoff).map((value, index) => value * 2 ** pluck[index]!);
  const filtered = ladder(gated, cutoff, { resonance: options.resonance ?? 0.14, drive: 1.6, slope: 24 });
  const bent = drive(filtered, { shape: "tanh", gainDb: shadeOf(grid, options.driveDb), bias: 0.1 });
  const dirt = highpass(drive(bent, { shape: "fold", gainDb: 5 }), 900, 24);
  const mixed = sum(bent, eq(dirt, [{ kind: "highCut", hz: 7000, slope: 12 }, { kind: "highShelf", hz: 2500, db: -4 }]));
  const moved = options.notch === undefined ? mixed : phaser(mixed, { center: shadeOf(grid, options.notch), stages: 4, feedback: 0.35, mix: 0.5 });
  const shaped = eq(moved, [
    { kind: "bell", hz: 280, db: -3, q: 0.8 },
    { kind: "bell", hz: 760, db: 3, q: 0.7 },
    { kind: "bell", hz: 1900, db: -1, q: 0.9 },
    { kind: "highCut", hz: 10000, slope: 12 },
  ]);
  return highpass(squash(shaped, { amount: options.squeeze ?? 0.45, crossovers: [260, 2400] }), options.lowCutHz ?? 82, 24);
};
