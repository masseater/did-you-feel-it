import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  clamp,
  hz,
  lowpass,
  readAudio,
  readRaw,
  SR,
  stereo,
  toMono,
  varispeed,
  writeRaw,
  type Signal,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import type { FileRef } from "./sources.ts";

export const BANK = fileURLToPath(new URL("../.bank/", import.meta.url));

export type Reed = {
  midi: number;
  hz: number;
  speak: number;
  from: number;
  to: number;
  audio: Stereo;
};

type Card = Omit<Reed, "audio">;

const envelopeOf = (mono: Float32Array, size: number): Float64Array => {
  const out = new Float64Array(Math.floor(mono.length / size));
  for (let cell = 0; cell < out.length; cell += 1) {
    let power = 0;
    for (let index = 0; index < size; index += 1) power += mono[cell * size + index]! ** 2;
    out[cell] = Math.sqrt(power / size);
  }
  return out;
};

const pitchOf = (mono: Float32Array, start: number, near: number): number => {
  const window = 8192;
  const low = Math.floor(SR / (near * 1.06));
  const high = Math.ceil(SR / (near / 1.06));
  const scores: number[] = [];
  for (let lag = low - 1; lag <= high + 1; lag += 1) {
    let cross = 0;
    let first = 0;
    let second = 0;
    for (let index = 0; index < window; index += 1) {
      const a = mono[start + index] ?? 0;
      const b = mono[start + index + lag] ?? 0;
      cross += a * b;
      first += a * a;
      second += b * b;
    }
    scores.push(cross / Math.sqrt(first * second + 1e-20));
  }
  let best = 1;
  for (let index = 1; index < scores.length - 1; index += 1) if (scores[index]! > scores[best]!) best = index;
  const before = scores[best - 1]!;
  const middle = scores[best]!;
  const after = scores[best + 1]!;
  const offset = (0.5 * (before - after)) / (before - 2 * middle + after || 1);
  return SR / (low - 1 + best + clamp(offset, -1, 1));
};

const straighten = (source: Stereo, near: number): { audio: Stereo; hz: number; start: number; end: number } => {
  const mono = toMono(source);
  const cell = 480;
  const level = envelopeOf(mono, cell);
  const top = level.reduce((high, value) => Math.max(high, value), 0);
  let start = 0;
  while (level[start]! < top * 0.1) start += 1;
  let end = level.length - 1;
  while (level[end]! < top * 0.1) end -= 1;
  const middle = Math.round(((start + end) / 2) * cell);
  const carrier = pitchOf(mono, Math.max(0, middle - 4096), near);
  const real = new Float32Array(mono.length);
  const imaginary = new Float32Array(mono.length);
  for (let index = 0; index < mono.length; index += 1) {
    const angle = (2 * Math.PI * carrier * index) / SR;
    real[index] = mono[index]! * Math.cos(angle);
    imaginary[index] = -mono[index]! * Math.sin(angle);
  }
  const reach = Math.min(24, carrier * 0.3);
  const smoothReal = lowpass(lowpass(real, reach, 12), reach, 12);
  const smoothImaginary = lowpass(lowpass(imaginary, reach, 12), reach, 12);
  const delay = Math.round((SR / reach) * 0.45);
  const phase = new Float64Array(mono.length);
  let turned = 0;
  let previous = 0;
  const steadyFrom = Math.min(mono.length - 1, start * cell + Math.round(0.06 * SR));
  const steadyTo = Math.max(steadyFrom + 1, end * cell - Math.round(0.03 * SR));
  for (let index = 0; index < mono.length; index += 1) {
    const read = Math.min(mono.length - 1, index + delay);
    const angle = Math.atan2(smoothImaginary[read]!, smoothReal[read]!);
    let change = angle - previous;
    change -= 2 * Math.PI * Math.round(change / (2 * Math.PI));
    if (index >= steadyFrom && index <= steadyTo) turned += change;
    previous = angle;
    phase[index] = turned;
  }
  const period = Math.max(8, Math.round(SR / near));
  const target = SR / period;
  const length = Math.ceil((mono.length * carrier) / target) + 8;
  const rate = new Float32Array(length);
  let position = 0;
  for (let index = 0; index < length; index += 1) {
    const whole = clamp(Math.round(position), 1, mono.length - 2);
    const local = carrier + ((phase[whole + 1]! - phase[whole - 1]!) * SR) / (4 * Math.PI);
    const speed = clamp(target / clamp(local, carrier * 0.9, carrier * 1.1), 0.8, 1.25);
    rate[index] = speed;
    position += speed;
  }
  const audio = varispeed(source, rate);
  const scaleTime = (at: number): number => Math.round((at * carrier) / target);
  return { audio, hz: target, start: scaleTime(start * cell), end: scaleTime(end * cell) };
};

const steady = (audio: Stereo, from: number, to: number): Stereo => {
  const cell = 960;
  const level = envelopeOf(toMono(audio), cell);
  const first = Math.floor(from / cell);
  const last = Math.floor(to / cell);
  let total = 0;
  for (let index = first; index < last; index += 1) total += level[index]!;
  const mean = total / Math.max(1, last - first);
  const smooth = level.map((_, index) => {
    let sum = 0;
    let count = 0;
    for (let near = Math.max(0, index - 6); near <= Math.min(level.length - 1, index + 6); near += 1) {
      sum += level[near]!;
      count += 1;
    }
    return sum / count;
  });
  const out = stereo(audio.left.length);
  for (let index = 0; index < audio.left.length; index += 1) {
    const place = index / cell - 0.5;
    const low = clamp(Math.floor(place), 0, smooth.length - 2);
    const part = clamp(place - low, 0, 1);
    const near = smooth[low]! + (smooth[low + 1]! - smooth[low]!) * part;
    const wanted = clamp((mean / Math.max(near, mean * 0.25)) ** 0.85, 0.4, 2.5);
    const amount = clamp((index - from) / (0.25 * SR), 0, 1);
    const gain = (1 + (wanted - 1) * amount) / Math.max(mean, 1e-9) / 8;
    out.left[index] = audio.left[index]! * gain;
    out.right[index] = audio.right[index]! * gain;
  }
  return out;
};

export const prepareReed = (file: FileRef, midi: number, options: { settleSec?: number } = {}): Reed => {
  const source = readAudio(rawPath(file));
  const { audio, hz: target, start, end } = straighten(source, hz(midi));
  const period = Math.round(SR / target);
  const from = start + Math.round((options.settleSec ?? 0.9) * SR);
  const available = end - Math.round(0.35 * SR) - from;
  const turns = Math.floor(available / period);
  if (turns < 8) throw new Error("鳴り続ける部分が短すぎます: " + file.path);
  const to = from + turns * period;
  const level = envelopeOf(toMono(audio), 240);
  const settled = level.slice(Math.floor(from / 240), Math.floor(to / 240)).reduce((sum, value) => sum + value, 0) / Math.max(1, Math.floor(to / 240) - Math.floor(from / 240));
  let speak = Math.floor(start / 240);
  while (speak < level.length && level[speak]! < settled * 0.5) speak += 1;
  return { midi, hz: target, speak: speak * 240, from, to, audio: steady(audio, from, to) };
};

const loaded = new Map<string, Reed>();

export const reed = (file: FileRef, midi: number, options: { settleSec?: number } = {}): Reed => {
  const key = file.source + "/" + file.path.split("/").at(-1)! + "@" + String(midi);
  const known = loaded.get(key);
  if (known !== undefined) return known;
  const path = join(BANK, "reed", key + ".f32");
  const cardPath = path + ".json";
  if (!existsSync(cardPath)) {
    const made = prepareReed(file, midi, options);
    mkdirSync(dirname(path), { recursive: true });
    writeRaw(path, made.audio);
    const { audio: _, ...card } = made;
    writeFileSync(cardPath, JSON.stringify(card));
  }
  const card = JSON.parse(readFileSync(cardPath, "utf8")) as Card;
  const made: Reed = { ...card, audio: readRaw(path) };
  loaded.set(key, made);
  return made;
};

export const longClarinet = (midi: number, level: 1 | 2 | 3): Reed => {
  const names: ReadonlyArray<readonly [string, number]> = [
    ["D2", 50], ["F2", 53], ["A#2", 58], ["D3", 62], ["F3", 65], ["A#3", 70], ["D4", 74], ["F4", 77], ["A#4", 82], ["D5", 86],
  ];
  const [name, sounding] = names.reduce((best, item) => (Math.abs(item[1] - midi) < Math.abs(best[1] - midi) ? item : best));
  return reed(
    { source: "vsco", path: "Woodwinds/Clarinet/susLong/DCClar_susLong_" + name + "_v" + String(level) + "_rr1_sum.wav" },
    sounding,
  );
};

export const held = (source: Reed, seconds: number): Stereo => {
  const cross = Math.min(Math.round(0.3 * SR), Math.floor((source.to - source.from) / 3));
  const turn = source.to - source.from;
  const length = source.to + Math.ceil((seconds * SR) / turn) * turn;
  const out = stereo(length);
  const lay = (channel: Float32Array, target: Float32Array): void => {
    target.set(channel.subarray(0, source.to));
    for (let end = source.to; end < length; end += turn) {
      for (let index = 0; index < cross; index += 1) {
        const amount = (index + 1) / cross;
        const place = end - cross + index;
        target[place] = target[place]! * (1 - amount) + channel[source.from - cross + index]! * amount;
      }
      const room = Math.min(turn, length - end);
      target.set(channel.subarray(source.from, source.from + room), end);
    }
  };
  lay(source.audio.left, out.left);
  lay(source.audio.right, out.right);
  return out;
};

export const zeroOf = (source: Reed): number => {
  const mono = toMono({ left: source.audio.left.subarray(source.from, source.to), right: source.audio.right.subarray(source.from, source.to) });
  const omega = (2 * Math.PI * source.hz) / SR;
  const count = Math.min(mono.length, Math.round((SR / source.hz) * 24));
  let real = 0;
  let imaginary = 0;
  for (let index = 0; index < count; index += 1) {
    real += mono[index]! * Math.cos(omega * index);
    imaginary -= mono[index]! * Math.sin(omega * index);
  }
  const phase = Math.atan2(imaginary, real);
  const turn = (((-Math.PI / 2 - phase) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return source.from + Math.round(turn / omega);
};

export type Blow = {
  frequency: Signal;
  length: number;
  start?: number;
};

export const blow = (source: Reed, options: Blow): Stereo => {
  const { frequency, length } = options;
  const start = options.start ?? 0;
  let travel = 0;
  const rate = new Float32Array(length);
  if (typeof frequency === "number") {
    rate.fill(frequency / source.hz);
    travel = (length * frequency) / source.hz;
  } else {
    for (let index = 0; index < length; index += 1) {
      rate[index] = frequency[index]! / source.hz;
      travel += rate[index]!;
    }
  }
  const end = Math.ceil(start + travel + 64);
  if (end <= source.to) {
    return varispeed({ left: source.audio.left.subarray(start, end), right: source.audio.right.subarray(start, end) }, rate);
  }
  const long = held(source, (end - source.to) / SR + 0.1);
  return varispeed({ left: long.left.subarray(start, end), right: long.right.subarray(start, end) }, rate);
};
