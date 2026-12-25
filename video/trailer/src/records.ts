import { clamp, smooth } from "../../mv/stage/src/track.ts";
import type { Row, Score } from "./score.ts";
import { DROP, END, PITCH, SWING } from "./sheet.ts";

export const HANG = PITCH - 226;
export const SOLID = 2;
export const WIPED = 7;

const PULSE = 128;
const SLOPE = 112;
const TURN = [0.62, 0.86] as const;
const SLOSH = 78;
const SLIP = 64;
const SLIPS = [22, 44];

export const farOf = (x: number) => (x - DROP) / (END - DROP);

export const riseOf = (score: Score) => (line: number, sec: number, x: number) => {
  const row = score.rows[line]!;
  const far = farOf(x);
  if (line === 6) return HANG;
  if (sec < row.drop) return 0;
  if (line === 0) return far < 1 ? PULSE * Math.sin(Math.PI * far) ** 2 : 0;
  if (line === 3) {
    const climb = SLOPE / TURN[0];
    if (far < TURN[0]) return climb * far;
    if (far < TURN[1]) return SLOPE * smooth(TURN[1], TURN[0], far);
    return climb * (far - TURN[1]);
  }
  if (line === 5) return SLOSH * Math.sin(Math.PI * 2 * 3 * far);
  if (line === 9) return SLIPS.reduce((sum, step) => sum + SLIP * smooth(row.drop + step * row.step, row.drop + step * row.step + 0.024, sec), 0);
  return 0;
};

export const damped = (since: number) => Math.sin(since * Math.PI * 2 * SWING) * 0.5 ** (since * SWING);

export const dice = (index: number) => {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

type Record_ = (sec: number, x: number, stroke: number) => number;

const vigorOf = (score: Score, row: Row) => {
  const cell = 0.02;
  const count = Math.ceil((row.end - row.drop) / cell);
  const force = Array.from({ length: count }, (_, index) => {
    let sum = 0;
    for (let step = -12; step <= 12; step++) sum += score.wave(row.drop + index * cell + step * 0.004) ** 2;
    return Math.sqrt(sum / 25);
  });
  const usual = force.toSorted((a, b) => a - b)[Math.floor(count * 0.85)] || 1;
  return (sec: number) => 0.7 + 0.36 * Math.min(1.2, (force[Math.round(clamp((sec - row.drop) / cell, 0, count - 1))] ?? 0) / usual);
};

const spike = (v: number) => (v < -1 || v > 1 ? 0 : v < -0.35 ? (v + 1) / 0.65 : v < 0.3 ? 1 - ((v + 0.35) / 0.65) * 1.8 : -0.8 * (1 - (v - 0.3) / 0.7));

const drumbeats = (): Record_ => {
  const beats: Array<{ x: number; wide: number }> = [];
  for (let x = DROP + 170, gap = 300; x < END - 8; x += gap, gap = Math.max(15, gap * 0.875)) beats.push({ x, wide: Math.min(21, gap * 0.52) });
  let near = 0;
  return (_, x) => {
    while (near < beats.length - 1 && beats[near + 1]!.x - x < x - beats[near]!.x) near++;
    const beat = beats[near]!;
    return (104 + 18 * dice(near)) * spike((x - beat.x) / beat.wide);
  };
};

const passes = (): Record_ => (_, x) => {
  const place = farOf(x) * 8;
  const pass = Math.floor(place);
  if (pass > 6) return 0;
  const v = (place - pass - 0.08) / 0.56;
  const shape = v < 0 ? 0 : v < 1 ? Math.sin(Math.PI * v ** 0.6) : v < 1.5 ? -0.2 * Math.sin(Math.PI * (v - 1) * 2) : 0;
  return 176 * 0.8 ** pass * shape;
};

const shadow = (row: Row): Record_ => {
  const start = row.drop + 26 * row.step;
  let from = NaN;
  return (sec, x) => {
    if (sec < start) return 0;
    if (Number.isNaN(from)) from = x;
    const run = x - from;
    return 212 * Math.sin((run / 112) * Math.PI * 2) * 0.5 ** (run / 300) * smooth(0, 20, run);
  };
};

const ripples = (): Record_ => (_, x) => 104 * Math.sin((x - DROP) * ((Math.PI * 2) / 118)) * Math.sin(Math.PI * clamp(farOf(x), 0, 1)) ** 1.6;

const week = (score: Score, row: Row): Record_ => {
  const days = score.hits(row, ["lead"], { from: row.drop - 0.01, to: row.end - 0.01 }).map((hit) => hit.sec);
  const rest = (row.end + 2 * days.at(-1)!) / 3;
  return (sec, _, stroke) => {
    const day = days.findLastIndex((start) => start <= sec + 1e-3);
    const until = days[day + 1] ?? rest;
    const share = clamp((sec - days[day]!) / (until - days[day]!));
    const high = day < 5 ? 112 : 30;
    const tall = sec < rest ? high * Math.sin(Math.PI * share) ** 0.7 + 7 : 7;
    return (stroke % 2 ? 1 : -1) * tall * (0.45 + 0.55 * dice(stroke));
  };
};

const ringing = (row: Row): Record_ => (sec) => 238 * Math.sin((sec - row.drop) * Math.PI * 2 * SWING) * 0.5 ** ((sec - row.drop) * 0.62);

export const recordOf = (score: Score, row: Row, line: number): { wave: Record_; jagged: boolean; settles: boolean } => {
  const vigor = vigorOf(score, row);
  const plain = { jagged: false, settles: true };
  const sized = (record: Record_): Record_ => (sec, x, stroke) => record(sec, x, stroke) * vigor(sec);
  if (line === 1) return { ...plain, wave: sized(drumbeats()) };
  if (line === SOLID) return { ...plain, wave: (sec) => clamp(score.wave(sec) * 5, -1, 1) * 112 };
  if (line === 4) return { ...plain, wave: passes() };
  if (line === 6) return { ...plain, wave: shadow(row) };
  if (line === 8) return { ...plain, wave: sized(ripples()) };
  if (line === 10) return { ...plain, wave: sized(week(score, row)), jagged: true };
  if (line === 11) return { ...plain, wave: ringing(row), settles: false };
  return { ...plain, wave: () => 0, settles: line !== 5 && line !== WIPED };
};
