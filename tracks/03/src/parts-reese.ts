import {
  clip,
  db,
  drive,
  eq,
  gained,
  highpass,
  hz,
  lowpass,
  mixInto,
  multiband,
  normalize,
  oscillate,
  phaser,
  SAW,
  scale,
  SETTLE_HZ,
  SQUARE,
  squash,
  stereo,
  sum,
  unison,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { narrowLow, STAR } from "./voice.ts";

const regions = (events: readonly Note[]): Note[][] => {
  const groups: Note[][] = [];
  for (const note of [...events].sort((one, two) => one.step - two.step)) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (group === undefined || last === undefined || note.step - (last.step + last.len) > 32) groups.push([note]);
    else group.push(note);
  }
  return groups;
};

export type ReeseOptions = {
  cents?: number;
  voices?: number;
  seed: string;
  open: Float32Array;
  phase: Float32Array;
  drivenDb?: number;
  gateMs?: number;
  lowHz?: number;
  star?: number;
};

export const reese = (grid: Grid, events: readonly Note[], options: ReeseOptions): Stereo => {
  const out = stereo(grid.length);
  for (const group of regions(events)) {
    const first = group[0]!;
    const last = group.at(-1)!;
    const start = Math.max(0, grid.sample(first.step));
    const end = Math.min(grid.length, grid.sample(last.step + last.len) + 2400);
    const length = end - start;
    if (length <= 0) continue;
    const frequency = new Float32Array(length);
    const level = new Float32Array(length);
    let current = hz(first.midi);
    const ramp = (options.gateMs ?? 9) * 48;
    let pointer = 0;
    for (let index = 0; index < length; index += 1) {
      while (pointer + 1 < group.length && grid.sample(group[pointer + 1]!.step) - start <= index) pointer += 1;
      const note = group[pointer]!;
      const target = hz(note.midi);
      current += (target - current) * (note.glide === true ? 0.0006 : 0.006);
      const from = grid.sample(note.step) - start;
      const turns = note.tag === "settle" ? Math.max(0, ((index - from) / 48000) * SETTLE_HZ) : 0;
      frequency[index] = turns > 0 && turns < 9 ? current * 2 ** ((2.6 * 2 ** -turns * Math.sin(2 * Math.PI * turns)) / 12) : current;
      const to = grid.sample(note.step + note.len) - start;
      const inside = index >= from && index < to;
      level[index] = inside ? Math.min(1, (index - from) / 96) * Math.min(1, (to - index) / ramp) * db((note.vel - 1) * 12) : 0;
    }
    const open = options.open.subarray(start, end);
    const phase = options.phase.subarray(start, end);
    const saws = unison(SAW, frequency, length, { voices: options.voices ?? 6, cents: options.cents ?? 24, seed: options.seed, spread: 1 });
    const under = oscillate(SQUARE, frequency, length);
    const source = sum(saws, scale(under, 0.35));
    const moved = phaser(phaser(source, { center: phase.map((value) => 260 * 2 ** (value * 3)), stages: 8, feedback: 0.55, mix: 0.5 }), {
      center: phase.map((value) => 900 * 2 ** ((1 - value) * 2.2)),
      stages: 6,
      feedback: 0.4,
      mix: 0.45,
    });
    const hot = multiband(moved, [220, 1100], (band, index) => drive(band, { shape: "tanh", gainDb: (options.drivenDb ?? 14) + [0, 3, 6][index]!, bias: 0.08 }));
    const starry = eq(hot, [
      { kind: "bell", hz: STAR.crown, db: 3 * (options.star ?? 1), q: 3 },
      { kind: "bell", hz: STAR.e[0], db: 7 * (options.star ?? 1), q: 3.5 },
      { kind: "bell", hz: STAR.e[1], db: 7 * (options.star ?? 1), q: 4 },
    ]);
    const cutoff = open.map((value) => 420 * 2 ** (value * 4));
    const shaped = squash(lowpass(starry, cutoff, 24), { amount: 0.5 });
    const bitten = clip(gained(normalize(shaped, 0), 4), { ceilingDb: 0, softness: 0.6 });
    const clean = narrowLow(highpass(bitten, options.lowHz ?? 85, 24), 240);
    mixInto(out, normalize(scale(clean, level), -6), start);
  }
  return out;
};

export const twisted = (grid: Grid, events: readonly Note[], from: number, to: number): Stereo => {
  const start = Math.max(0, grid.sample(from));
  const end = Math.min(grid.length, grid.sample(to));
  const span = grid.sample(to) - grid.sample(from);
  const origin = grid.sample(from);
  const open = new Float32Array(grid.length);
  const phase = new Float32Array(grid.length);
  const stepSamples = grid.stepSec * 48000;
  for (let index = start; index < end; index += 1) {
    const amount = (index - origin) / span;
    const steps = (index - origin) / stepSamples;
    const stage = Math.min(4, Math.floor(amount * 5));
    const period = [16, 8, 4, 2, 1][stage]!;
    const turn = (steps % period) / period;
    const wave = 0.5 - 0.5 * Math.cos(2 * Math.PI * turn);
    open[index] = amount * 0.55 + wave * (0.2 + 0.35 * amount);
    phase[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * steps) / 64);
  }
  const raw = reese(grid, events, { seed: "twist", open, phase, cents: 30, voices: 7, drivenDb: 12, gateMs: 40, lowHz: 70 });
  const rise = new Float32Array(grid.length);
  for (let index = start; index < end; index += 1) rise[index] = db(-12 + 12 * ((index - origin) / span));
  return scale(raw, rise);
};
