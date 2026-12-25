import { execFileSync } from "node:child_process";
import { hz, midi, SR } from "../../../../common/src/index.ts";
import { fft } from "../../../../common/src/fft.ts";

export const F1 = hz(midi("F1"));

const NATIVE = 999;

export type Tremor = { samples: Float32Array; rate: number };

export const readTremor = (path: string): Tremor => {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", String(NATIVE), "-"], {
    maxBuffer: 2 ** 28,
  });
  return {
    samples: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
    rate: NATIVE,
  };
};

const SIZE = 4096;
const WINDOW = 420;

const spectrumAt = (tremor: Tremor, center: number): Float64Array => {
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < WINDOW; index += 1) {
    const at = Math.round(center) - WINDOW / 2 + index;
    const shape = 0.5 - 0.5 * Math.cos((2 * Math.PI * (index + 0.5)) / WINDOW);
    real[index] = (tremor.samples[at] ?? 0) * shape;
  }
  fft(real, imaginary);
  return Float64Array.from({ length: SIZE / 2 }, (_, bin) => Math.hypot(real[bin]!, imaginary[bin]!));
};

const LOW = 36;
const HIGH = 52;
const GRID = 0.05;
const COUNT = Math.round((HIGH - LOW) / GRID) + 1;

const salience = (spectrum: Float64Array, rate: number): Float64Array => {
  let floor = 0;
  for (const value of spectrum) floor += value;
  floor /= spectrum.length;
  return Float64Array.from({ length: COUNT }, (_, index) => {
    const pitch = LOW + index * GRID;
    let total = 0;
    for (let harmonic = 1; harmonic * pitch < rate / 2 - 4; harmonic += 1) {
      const place = (harmonic * pitch * SIZE) / rate;
      const whole = Math.floor(place);
      const part = place - whole;
      total += Math.log1p((spectrum[whole]! * (1 - part) + spectrum[whole + 1]! * part) / floor);
      const between = ((harmonic - 0.5) * pitch * SIZE) / rate;
      total -= 0.5 * Math.log1p(spectrum[Math.round(between)]! / floor);
    }
    return total;
  });
};

export type Track = { hop: number; from: number; pitch: Float64Array; strength: Float64Array };

export const trackPitch = (tremor: Tremor, fromSec: number, toSec: number, hopSec = 0.04): Track => {
  const frames = Math.floor((toSec - fromSec) / hopSec);
  const scores = Array.from({ length: frames }, (_, frame) =>
    salience(spectrumAt(tremor, (fromSec + frame * hopSec) * tremor.rate), tremor.rate),
  );
  const best = scores.map((score) => Float64Array.from(score));
  const from: Int32Array[] = [];
  const reach = 6;
  for (let frame = 1; frame < frames; frame += 1) {
    const back = new Int32Array(COUNT);
    for (let index = 0; index < COUNT; index += 1) {
      let winner = index;
      let value = Number.NEGATIVE_INFINITY;
      for (let step = -reach; step <= reach; step += 1) {
        const other = index + step;
        if (other < 0 || other >= COUNT) continue;
        const candidate = best[frame - 1]![other]! - 0.25 * Math.abs(step);
        if (candidate > value) {
          value = candidate;
          winner = other;
        }
      }
      best[frame]![index]! += value;
      back[index] = winner;
    }
    from.push(back);
  }
  const pitch = new Float64Array(frames);
  const strength = new Float64Array(frames);
  let state = 0;
  best[frames - 1]!.forEach((value, index) => {
    if (value > best[frames - 1]![state]!) state = index;
  });
  for (let frame = frames - 1; frame >= 0; frame -= 1) {
    const score = scores[frame]!;
    const before = score[state - 1] ?? 0;
    const middle = score[state]!;
    const after = score[state + 1] ?? 0;
    const bend = before - 2 * middle + after;
    pitch[frame] = LOW + (state + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / bend)) : 0)) * GRID;
    strength[frame] = middle;
    if (frame > 0) state = from[frame - 1]![state]!;
  }
  return { hop: hopSec, from: fromSec, pitch: smooth(pitch, 3), strength };
};

const smooth = (values: Float64Array, reach: number): Float64Array =>
  values.map((_, index) => {
    let total = 0;
    let weight = 0;
    for (let step = -reach; step <= reach; step += 1) {
      const value = values[index + step];
      if (value === undefined) continue;
      const amount = 1 + Math.cos((Math.PI * step) / (reach + 1));
      total += value * amount;
      weight += amount;
    }
    return total / weight;
  });

const REACH = 24;

const sinc = (samples: Float32Array, position: number, cutoff: number): number => {
  const whole = Math.floor(position);
  let value = 0;
  for (let tap = -REACH + 1; tap <= REACH; tap += 1) {
    const distance = position - whole - tap;
    const shape = 0.5 + 0.5 * Math.cos((Math.PI * distance) / REACH);
    const kernel = distance === 0 ? cutoff : Math.sin(Math.PI * distance * cutoff) / (Math.PI * distance);
    value += (samples[whole + tap] ?? 0) * kernel * shape;
  }
  return value;
};

export const flatten = (tremor: Tremor, track: Track, target = F1, rate = SR): Float32Array => {
  const step = 1 / 200;
  const points = Math.floor((track.hop * (track.pitch.length - 1)) / step);
  const cycles = new Float64Array(points + 1);
  for (let point = 1; point <= points; point += 1) {
    const place = ((point - 0.5) * step) / track.hop;
    const whole = Math.floor(place);
    const part = place - whole;
    const pitch = track.pitch[whole]! * (1 - part) + (track.pitch[whole + 1] ?? track.pitch[whole]!) * part;
    cycles[point] = cycles[point - 1]! + pitch * step;
  }
  const length = Math.floor((cycles[points]! / target) * rate);
  const out = new Float32Array(length);
  let cursor = 0;
  for (let index = 0; index < length; index += 1) {
    const wanted = (index / rate) * target;
    while (cursor < points - 1 && cycles[cursor + 1]! < wanted) cursor += 1;
    const part = (wanted - cycles[cursor]!) / (cycles[cursor + 1]! - cycles[cursor]!);
    const sec = track.from + (cursor + part) * step;
    out[index] = sinc(tremor.samples, sec * tremor.rate, 0.98);
  }
  return out;
};
