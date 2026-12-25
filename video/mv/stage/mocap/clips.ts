import { writeFileSync } from "node:fs";
import { POINTS, readMotion, type Motion } from "./bvh.ts";

export type Order = {
  name: string;
  from: string;
  start?: number;
  end?: number;
  loop?: [number, number];
  steps?: number;
  turn?: number | "travel" | "chest";
  still?: boolean;
};

export const GRAIN = 6000;

const width = POINTS.length * 3;
const at = (name: (typeof POINTS)[number]) => POINTS.indexOf(name) * 3;

const turned = (motion: Motion, first: number, last: number, turn: Order["turn"]) => {
  let angle = 0;
  const { places } = motion;
  if (typeof turn === "number") angle = (turn * Math.PI) / 180;
  else if (turn === "travel") {
    const dx = places[last * width]! - places[first * width]!;
    const dz = places[last * width + 2]! - places[first * width + 2]!;
    angle = Math.atan2(dz, dx);
  } else {
    let dx = 0;
    let dz = 0;
    for (let frame = first; frame <= last; frame++) {
      dx += places[frame * width + at("RightArm")]! - places[frame * width + at("LeftArm")]!;
      dz += places[frame * width + at("RightArm") + 2]! - places[frame * width + at("LeftArm") + 2]!;
    }
    angle = Math.atan2(dz, dx) - Math.PI / 2;
  }
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = new Float64Array((last - first + 1) * width);
  const x0 = places[first * width]!;
  const z0 = places[first * width + 2]!;
  for (let frame = first; frame <= last; frame++)
    for (let point = 0; point < POINTS.length; point++) {
      const from = frame * width + point * 3;
      const to = (frame - first) * width + point * 3;
      const x = places[from]! - x0;
      const z = places[from + 2]! - z0;
      out[to] = x * c + z * s;
      out[to + 1] = places[from + 1]!;
      out[to + 2] = -x * s + z * c;
    }
  return out;
};

const feet = ["LeftFoot", "LeftToeBase", "LeftToeBaseEnd", "RightFoot", "RightToeBase", "RightToeBaseEnd"] as const;

const sample = (data: Float64Array, place: number, into: Float64Array) => {
  const count = data.length / width;
  const low = Math.max(0, Math.min(count - 2, Math.floor(place)));
  const mix = place - low;
  for (let index = 0; index < width; index++) into[index] = data[low * width + index]! * (1 - mix) + data[(low + 1) * width + index]! * mix;
};

const bestLoop = (data: Float64Array, rate: number, shortest: number, longest: number) => {
  const count = data.length / width;
  const speed = 6;
  let best = { cost: Infinity, first: 0, last: 0 };
  const cost = (a: number, b: number) => {
    let sum = 0;
    const hipA = a * width;
    const hipB = b * width;
    for (let point = 0; point < POINTS.length; point++)
      for (let axis = 0; axis < 3; axis++) {
        const index = point * 3 + axis;
        const baseA = axis === 1 ? 0 : data[hipA + axis]!;
        const baseB = axis === 1 ? 0 : data[hipB + axis]!;
        const place = data[a * width + index]! - baseA - (data[b * width + index]! - baseB);
        const pace = data[(a + speed) * width + index]! - data[a * width + index]! - (data[(b + speed) * width + index]! - data[b * width + index]!);
        sum += place * place + pace * pace * 4;
      }
    return sum;
  };
  const energy = (first: number, last: number) => {
    let sum = 0;
    let seen = 0;
    for (let frame = first; frame < last; frame += 8, seen++)
      for (let value = 0; value < width; value++) {
        const axis = value % 3;
        const here = data[frame * width + value]! - (axis === 1 ? 0 : data[frame * width + axis]!);
        const start = data[first * width + value]! - (axis === 1 ? 0 : data[first * width + axis]!);
        sum += (here - start) ** 2;
      }
    return sum / seen;
  };
  for (let first = 0; first + shortest * rate + speed < count; first += 2)
    for (let last = Math.round(first + shortest * rate); last + speed < count && last <= first + longest * rate; last += 2) {
      const value = cost(first, last) / (0.02 + energy(first, last)) / (1 + 0.15 * ((last - first) / (longest * rate)));
      if (value < best.cost) best = { cost: value, first, last };
    }
  return best;
};

export type Clip = { name: string; count: number; rate: number; loop: boolean; stride: number; floor: number; places: Int16Array };

export const cut = (raw: string, order: Order): Clip & { cost: number; seconds: number } => {
  const motion = readMotion(raw + "/" + order.from + ".bvh");
  const first = Math.max(1, Math.round((order.start ?? 0) * motion.rate));
  const last = Math.min(motion.count - 1, Math.round((order.end ?? 1e6) * motion.rate));
  const data = turned(motion, first, last, order.turn ?? "chest");
  const pose = new Float64Array(width);
  const other = new Float64Array(width);
  let floor = Infinity;
  const lows: number[] = [];
  for (let frame = 0; frame * width < data.length; frame++) {
    let low = Infinity;
    for (const name of feet) low = Math.min(low, data[frame * width + at(name) + 1]!);
    lows.push(low);
  }
  floor = lows.toSorted((a, b) => a - b)[Math.floor(lows.length * 0.2)]!;
  if (!order.loop) {
    const rate = 60;
    const seconds = (last - first) / motion.rate;
    const count = Math.floor(seconds * rate) + 1;
    const places = new Int16Array(count * width);
    for (let index = 0; index < count; index++) {
      sample(data, (index / rate) * motion.rate, pose);
      for (let value = 0; value < width; value++)
        places[index * width + value] = Math.round(Math.max(-5.4, Math.min(5.4, pose[value]! - (value % 3 === 1 ? floor : 0))) * GRAIN);
    }
    return { name: order.name, count, rate, loop: false, stride: 0, floor, places, cost: 0, seconds };
  }
  const found = bestLoop(data, motion.rate, order.loop[0], order.loop[1]);
  const span = found.last - found.first;
  const seconds = span / motion.rate;
  const stride = order.still ? 0 : data[found.last * width]! - data[found.first * width]!;
  const drift = [data[found.last * width]! - data[found.first * width]!, 0, data[found.last * width + 2]! - data[found.first * width + 2]!];
  const start = [data[found.first * width]!, 0, data[found.first * width + 2]!];
  const count = order.steps ?? 64;
  const places = new Int16Array(count * width);
  const blend = Math.min(span * 0.25, motion.rate * 0.16);
  for (let index = 0; index < count; index++) {
    const place = found.first + (index / count) * span;
    sample(data, place, pose);
    for (let value = 0; value < width; value++) pose[value]! -= start[value % 3]! + drift[value % 3]! * (index / count) + (value % 3 === 1 ? floor : 0);
    const toEnd = found.last - place;
    if (toEnd < blend && place - span >= 0) {
      sample(data, place - span, other);
      const weight = 0.5 * (1 - toEnd / blend);
      for (let value = 0; value < width; value++)
        pose[value] = pose[value]! * (1 - weight) + (other[value]! - start[value % 3]! - drift[value % 3]! * (index / count - 1) - (value % 3 === 1 ? floor : 0)) * weight;
    }
    const fromStart = place - found.first;
    if (fromStart < blend && (place + span) * width + width * 2 < data.length) {
      sample(data, place + span, other);
      const weight = 0.5 * (1 - fromStart / blend);
      for (let value = 0; value < width; value++)
        pose[value] = pose[value]! * (1 - weight) + (other[value]! - start[value % 3]! - drift[value % 3]! * (index / count + 1) - (value % 3 === 1 ? floor : 0)) * weight;
    }
    for (let value = 0; value < width; value++) places[index * width + value] = Math.round(Math.max(-5.4, Math.min(5.4, pose[value]!)) * GRAIN);
  }
  return { name: order.name, count, rate: count / seconds, loop: true, stride, floor, places, cost: found.cost, seconds };
};

export const pack = (clips: Clip[]) => {
  const index = clips.map(({ name, count, rate, loop, stride }) => ({ name, count, rate, loop, stride }));
  const total = clips.reduce((sum, clip) => sum + clip.places.length, 0);
  const data = new Int16Array(total);
  let place = 0;
  for (const clip of clips) {
    data.set(clip.places, place);
    place += clip.places.length;
  }
  return { points: POINTS, grain: GRAIN, clips: index, data };
};

export const writePack = (path: string, clips: Clip[]) => {
  const { data, ...head } = pack(clips);
  const text = Buffer.from(JSON.stringify(head));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(text.length);
  const pad = Buffer.alloc((4 - ((4 + text.length) % 4)) % 4);
  writeFileSync(path, Buffer.concat([size, text, pad, Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
};
