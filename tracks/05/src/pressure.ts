import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { highpass, SR, varispeed, type Grid } from "../../../common/src/index.ts";

const FILE = fileURLToPath(new URL("../assets/pressure/majo.f32", import.meta.url));

export const ERUPTION_BAR = 16;
export const KM_PER_BAR = 1000;
export const STATION_KM = 8001;
export const ROUND_KM = 40030;
const METRES_PER_SECOND = 315;
const ERUPTION_SEC = 16 * 3600 + 28 * 60 + 48;

export const RECORD_SEC_PER_BAR = (KM_PER_BAR * 1000) / METRES_PER_SECOND;

export const passKm = (pass: number): number => {
  const turns = Math.floor(pass / 2) * ROUND_KM;
  return pass % 2 === 0 ? turns + STATION_KM : turns + ROUND_KM - STATION_KM;
};

export const recordSecAt = (bar: number): number => ERUPTION_SEC + (bar - ERUPTION_BAR) * RECORD_SEC_PER_BAR;

let held: Float32Array | undefined;

export const pressure = (): Float32Array => {
  if (held === undefined) {
    const file = readFileSync(FILE);
    held = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  }
  return held;
};

export const window = (fromSec: number, lengthSec: number): Float32Array => {
  const all = pressure();
  const start = Math.round(fromSec);
  const out = new Float32Array(Math.round(lengthSec));
  for (let index = 0; index < out.length; index += 1) {
    out[index] = all[Math.max(0, Math.min(all.length - 1, start + index))]!;
  }
  const first = out[0]!;
  const last = out[out.length - 1]!;
  for (let index = 0; index < out.length; index += 1) out[index]! -= first + ((last - first) * index) / (out.length - 1);
  return out;
};

export const played = (record: Float32Array, recordSecPerSec: number, lowCutHz = 18): Float32Array =>
  highpass(varispeed(record, recordSecPerSec / SR), lowCutHz, 12);

const eased = (record: Float32Array, reach: number): Float32Array => {
  const out = new Float32Array(record.length);
  let total = 0;
  const size = reach * 2 + 1;
  for (let index = -reach; index <= reach; index += 1) total += record[Math.max(0, Math.min(record.length - 1, index))]!;
  for (let index = 0; index < record.length; index += 1) {
    out[index] = total / size;
    total += record[Math.min(record.length - 1, index + reach + 1)]! - record[Math.max(0, index - reach)]!;
  }
  return out;
};

let calm: Float32Array | undefined;

const swell = (): Float32Array => {
  if (calm !== undefined) return calm;
  const all = pressure();
  const near = eased(eased(all, 240), 240);
  const wide = eased(eased(all, 5400), 5400);
  const moved = new Float32Array(all.length);
  const power = new Float32Array(all.length);
  for (let index = 0; index < all.length; index += 1) {
    moved[index] = near[index]! - wide[index]!;
    power[index] = moved[index]! ** 2;
  }
  const level = eased(power, 7200);
  for (let index = 0; index < all.length; index += 1) {
    moved[index] = Math.max(-1, Math.min(1, moved[index]! / (2.2 * Math.sqrt(level[index]! + 1))));
  }
  calm = moved;
  return moved;
};

const recordAt = (grid: Grid, index: number): number => {
  const start = grid.sample(0);
  return recordSecAt((index - start) / SR / grid.barSec);
};

export const breathing = (grid: Grid): Float32Array => {
  const source = swell();
  const out = new Float32Array(grid.length);
  const first = recordAt(grid, 0);
  const pace = (recordAt(grid, SR) - first) / SR;
  for (let index = 0; index < out.length; index += 1) {
    const place = first + pace * index;
    const whole = Math.floor(place);
    const near = source[Math.max(0, Math.min(source.length - 1, whole))]!;
    const next = source[Math.max(0, Math.min(source.length - 1, whole + 1))]!;
    out[index] = near + (next - near) * (place - whole);
  }
  return out;
};

export const layer = (grid: Grid): Float32Array => {
  const all = pressure();
  const first = recordAt(grid, 0);
  const pace = (recordAt(grid, SR) - first) / SR;
  const margin = 64;
  const start = Math.floor(first) - margin;
  const count = Math.ceil(pace * grid.length) + margin * 3;
  const piece = new Float32Array(count);
  const base = all[Math.max(0, Math.min(all.length - 1, start))]!;
  for (let index = 0; index < count; index += 1) piece[index] = all[Math.max(0, Math.min(all.length - 1, start + index))]! - base;
  const quick = varispeed(piece, pace);
  const from = Math.round((first - start) / pace);
  return highpass(highpass(quick.slice(from, from + grid.length), 38, 24), 38, 24);
};
