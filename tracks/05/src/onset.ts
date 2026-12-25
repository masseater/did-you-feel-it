import { fade, highpass, normalize, SR, stereo, toMono, type Stereo } from "../../../common/src/index.ts";
import type { Break } from "./slicer.ts";

export const LEAD_MS = 5;

const HOP = 24;

export const steepest = (mono: Float32Array, from: number, cells: number): number => {
  const level = new Float64Array(cells);
  for (let cell = 0; cell < cells; cell += 1) {
    let power = 1e-12;
    for (let index = 0; index < HOP * 2; index += 1) power += (mono[from + cell * HOP + index] ?? 0) ** 2;
    level[cell] = Math.sqrt(power);
  }
  let best = 1;
  let rise = 0;
  for (let cell = 2; cell < cells; cell += 1) {
    const change = level[cell]! - level[cell - 2]!;
    if (change > rise) {
      rise = change;
      best = cell;
    }
  }
  return from + (best - 1) * HOP;
};

export const led = (audio: Stereo, options: { searchMs?: number; aboveHz?: number; fadeMs?: number } = {}): Stereo => {
  const lead = Math.round((LEAD_MS / 1000) * SR);
  const mono = toMono(audio);
  const heard = options.aboveHz === undefined ? mono : highpass(mono, options.aboveHz, 12);
  const start = steepest(heard, -HOP * 2, Math.round((options.searchMs ?? 60) * 2)) - lead;
  const length = audio.left.length - start;
  const move = (channel: Float32Array): Float32Array => {
    const out = new Float32Array(length);
    out.set(channel.subarray(Math.max(0, start)), Math.max(0, -start));
    return out;
  };
  return normalize(fade({ left: move(audio.left), right: move(audio.right) }, (options.fadeMs ?? 1.5) / 1000, 0));
};

export const aligned = (source: Break, earlierMs: ReadonlyMap<number, number>): Break => {
  const total = source.audio.left.length;
  const slots = [...new Set(source.marks.map((mark) => mark.slot))].toSorted((first, second) => first - second);
  const around = total / source.step;
  const blend = Math.round(0.012 * SR);
  const out = stereo(total);
  const wrap = (index: number): number => ((index % total) + total) % total;
  slots.forEach((slot, index) => {
    const before = slots[index - 1] ?? slots.at(-1)! - around;
    const after = slots[index + 1] ?? slots[0]! + around;
    const start = Math.round(((before + slot) / 2) * source.step);
    const end = Math.round(((slot + after) / 2) * source.step);
    const shift = Math.round(((earlierMs.get(slot) ?? 0) / 1000) * SR);
    for (let position = start; position < end + blend; position += 1) {
      const gain = Math.min(1, (position - start) / blend, (end + blend - position) / blend);
      const target = wrap(position);
      const read = wrap(position + shift);
      out.left[target]! += source.audio.left[read]! * gain;
      out.right[target]! += source.audio.right[read]! * gain;
    }
  });
  return { ...source, audio: out };
};
