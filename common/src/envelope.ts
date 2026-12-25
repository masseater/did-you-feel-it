import { hz, lerp, SR, stereo, mixInto, type Stereo } from "./core.ts";
import type { Grid, Note } from "./score.ts";

export type Point = readonly [sec: number, value: number, curve?: number];

export const curve = (points: readonly Point[], length: number): Float32Array => {
  const out = new Float32Array(length);
  const first = points[0];
  if (first === undefined) return out;
  let cursor = 0;
  let [, held] = first;
  let previous = first;
  const startAt = Math.round(first[0] * SR);
  for (; cursor < Math.min(length, startAt); cursor += 1) out[cursor] = first[1];
  for (const point of points.slice(1)) {
    const from = Math.round(previous[0] * SR);
    const to = Math.round(point[0] * SR);
    const bendBy = point[2] ?? 0;
    for (; cursor < Math.min(length, to); cursor += 1) {
      const amount = (cursor - from) / Math.max(1, to - from);
      const shaped =
        bendBy === 0 ? amount : (Math.exp(-bendBy * amount) - 1) / (Math.exp(-bendBy) - 1);
      out[cursor] = lerp(previous[1], point[1], shaped);
    }
    held = point[1];
    previous = point;
  }
  for (; cursor < length; cursor += 1) out[cursor] = held;
  return out;
};

export type Adsr = { attack: number; decay: number; sustain: number; release: number; bend?: number };

export const adsr = (shape: Adsr, heldSec: number, length: number): Float32Array => {
  const out = new Float32Array(length);
  const bendBy = shape.bend ?? 4;
  const eased = (amount: number): number => (1 - Math.exp(-bendBy * amount)) / (1 - Math.exp(-bendBy));
  const attack = Math.max(1, Math.round(shape.attack * SR));
  const decay = Math.max(1, Math.round(shape.decay * SR));
  const release = Math.max(1, Math.round(shape.release * SR));
  const held = Math.round(heldSec * SR);
  const levelAt = (index: number): number => {
    if (index < attack) return index / attack;
    const passed = index - attack;
    if (passed < decay) return 1 + (shape.sustain - 1) * eased(passed / decay);
    return shape.sustain;
  };
  const last = levelAt(held);
  for (let index = 0; index < length; index += 1) {
    if (index < held) {
      out[index] = levelAt(index);
    } else {
      const passed = index - held;
      out[index] = passed >= release ? 0 : last * (1 - eased(passed / release));
    }
  }
  return out;
};

export type LfoShape = "sine" | "triangle" | "saw" | "ramp" | "square";

export const lfo = (
  rateHz: number,
  length: number,
  options: { shape?: LfoShape; phase?: number; low?: number; high?: number; from?: number } = {},
): Float32Array => {
  const out = new Float32Array(length);
  const low = options.low ?? 0;
  const high = options.high ?? 1;
  const shape = options.shape ?? "sine";
  for (let index = 0; index < length; index += 1) {
    const turned = ((index + (options.from ?? 0)) / SR) * rateHz + (options.phase ?? 0);
    const phase = turned - Math.floor(turned);
    const value =
      shape === "sine"
        ? 0.5 - 0.5 * Math.cos(2 * Math.PI * phase)
        : shape === "triangle"
          ? 1 - Math.abs(phase * 2 - 1)
          : shape === "saw"
            ? 1 - phase
            : shape === "ramp"
              ? phase
              : phase < 0.5
                ? 1
                : 0;
    out[index] = low + (high - low) * value;
  }
  return out;
};

export const automate = (grid: Grid, points: ReadonlyArray<readonly [step: number, value: number, curve?: number]>): Float32Array =>
  curve(
    points.map(([step, value, bendBy]): Point => [grid.sec(step), value, bendBy ?? 0]),
    grid.length,
  );

export type Voice = {
  note: Note;
  frequency: number;
  heldSec: number;
  length: number;
  index: number;
};

export const play = (
  grid: Grid,
  notes: readonly Note[],
  releaseSec: number,
  voice: (voice: Voice) => Float32Array | Stereo,
  options: { pan?: (note: Note, index: number) => number } = {},
): Stereo => {
  const out = stereo(grid.length);
  notes.forEach((note, index) => {
    const heldSec = grid.sec(note.len);
    const length = Math.round((heldSec + releaseSec) * SR);
    const audio = voice({ note, frequency: hz(note.midi), heldSec, length, index });
    mixInto(out, audio, grid.sample(note.step), { gain: note.vel, pan: options.pan?.(note, index) ?? 0 });
  });
  return out;
};
