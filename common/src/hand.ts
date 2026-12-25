import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db, fade, hz, lengthOf, mixInto, random, scale, seconds, SR, stereo, toMono, toStereo, type Stereo } from "./core.ts";
import { eq, highpass, lowpass } from "./filter.ts";
import { at, type Grid, type Hit, type Note } from "./score.ts";
import { pitched, sample } from "./sampler.ts";
import { convolveStereo } from "./space.ts";

export const HAND = fileURLToPath(new URL("../hand/", import.meta.url));

export const WAIT = [16, 14, 12, 10, 9, 8, 7, 6, 4, 3, 2, 0] as const;

export const waitOf = (track: number): number => {
  const wait = WAIT[track - 1];
  if (wait === undefined) throw new Error("曲番号は1から12です: " + String(track));
  return wait;
};

export const LOOSEN = [0, 1, 2, 4, 7, 11] as const;
export const ASK = [0, 2, 5, 10] as const;
export const SETTLE_HZ = 5.8;

export const loosen = (
  toBar: number,
  options: { unit?: number; vel?: number; softer?: number; tag?: string } = {},
): Hit[] => {
  const unit = options.unit ?? 1;
  const softer = options.softer ?? 0.86;
  return LOOSEN.map((place, index) => ({
    step: at(toBar) - (16 - place) * unit,
    vel: (options.vel ?? 1) * softer ** index,
    tag: options.tag ?? "loosen",
  }));
};

export const knockAt = (track: number, dropBar: number): Hit => ({
  step: at(dropBar) - waitOf(track),
  vel: 0.7,
  tag: "knock",
});

export const ask = (
  step: number,
  top: number,
  options: { unit?: number; fall?: number; vel?: number; hold?: number } = {},
): { notes: Note[]; stroke: Hit } => {
  const unit = options.unit ?? 1;
  const vel = options.vel ?? 0.8;
  const fall = options.fall ?? 5;
  return {
    notes: [
      { step, len: 1.5 * unit, midi: top, vel, tag: "ask" },
      { step: step + 2 * unit, len: 2.5 * unit, midi: top, vel, tag: "ask" },
      { step: step + 5 * unit, len: unit, midi: top, vel, tag: "ask" },
      { step: step + 6 * unit, len: (options.hold ?? 4) * unit, midi: top - fall, vel, glide: true, tag: "ask" },
    ],
    stroke: { step: step + 10 * unit, vel, tag: "ask" },
  };
};

export const settle = (length: number, options: { depth?: number; delaySec?: number; rateHz?: number } = {}): Float32Array => {
  const out = new Float32Array(length);
  const rate = options.rateHz ?? SETTLE_HZ;
  const depth = options.depth ?? 0.6;
  const from = seconds(options.delaySec ?? 0);
  for (let index = from; index < length; index += 1) {
    const turns = ((index - from) / SR) * rate;
    if (turns > 9) break;
    out[index] = depth * 2 ** -turns * Math.sin(2 * Math.PI * turns);
  }
  return out;
};

export const settled = (frequency: number, length: number, options: { depth?: number; delaySec?: number; rateHz?: number } = {}): Float32Array => {
  const move = settle(length, options);
  for (let index = 0; index < length; index += 1) move[index] = frequency * 2 ** (move[index]! / 12);
  return move;
};

export const settledGain = (length: number, options: { depthDb?: number; delaySec?: number; rateHz?: number } = {}): Float32Array => {
  const depth = options.depthDb ?? 9;
  const move = settle(length, { ...options, depth: 1 });
  for (let index = 0; index < length; index += 1) move[index] = db(depth * Math.min(0, move[index]!) * 1.4);
  return move;
};

const SPOKEN_FALL = [
  0, -0.11, -0.3, -0.5, -0.68, -0.97, -1.27, -1.41, -1.69, -2.33, -2.4, -2.56, -3.02, -3.3, -3.55, -3.69, -3.89, -4.18,
  -4.44, -4.6, -4.7, -4.85, -4.93, -5.02, -5.03,
] as const;

export const spokenFall = (length: number, options: { fall?: number; depth?: number } = {}): Float32Array => {
  const out = new Float32Array(length);
  const ratio = (options.fall ?? 5) / 5;
  const end = (SPOKEN_FALL.length - 1) * 0.01;
  const shake = settle(length, { depth: options.depth ?? 0.4, delaySec: end });
  for (let index = 0; index < length; index += 1) {
    const place = Math.min(SPOKEN_FALL.length - 1, index / SR / 0.01);
    const whole = Math.min(SPOKEN_FALL.length - 2, Math.floor(place));
    const here = SPOKEN_FALL[whole]! + (SPOKEN_FALL[whole + 1]! - SPOKEN_FALL[whole]!) * (place - whole);
    out[index] = Math.max(-5, here) * ratio + shake[index]!;
  }
  return out;
};

export type AskVoice = { note: Note; frequency: Float32Array; semitones: Float32Array; heldSec: number; length: number };

export const playAsk = (
  grid: Grid,
  notes: readonly Note[],
  releaseSec: number,
  voice: (voice: AskVoice) => Float32Array | Stereo,
  options: { depth?: number } = {},
): Stereo => {
  const out = stereo(grid.length);
  const ordered = notes.toSorted((first, second) => first.step - second.step);
  ordered.forEach((note, index) => {
    if (note.glide === true) return;
    const after = ordered[index + 1];
    const falling = after?.glide === true ? after : undefined;
    const heldSec = grid.sec(falling === undefined ? note.len : falling.step + falling.len - note.step);
    const length = seconds(heldSec + releaseSec);
    const semitones =
      falling === undefined
        ? new Float32Array(length)
        : spokenFall(length, { fall: note.midi - falling.midi, ...(options.depth === undefined ? {} : { depth: options.depth }) });
    const frequency = semitones.map((value) => hz(note.midi + value));
    mixInto(out, voice({ note, frequency, semitones, heldSec, length }), grid.sample(note.step), { gain: note.vel });
  });
  return out;
};

export const hush = (
  grid: Grid,
  bars: readonly number[],
  options: { from?: number; until?: number; floorDb?: number } = {},
): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  const floor = options.floorDb === undefined ? 0 : db(options.floorDb);
  const close = seconds(0.006);
  const open = seconds(0.002);
  for (const bar of bars) {
    const from = grid.sample(at(bar, options.from ?? 1.5));
    const until = grid.sample(at(bar, options.until ?? 4)) - open;
    for (let index = from; index < until + open && index < out.length; index += 1) {
      if (index < 0) continue;
      const down = Math.min(1, (index - from) / close);
      const up = Math.max(0, (index - until) / open);
      out[index] = Math.min(out[index]!, 1 + (floor - 1) * (down - up));
    }
  }
  return out;
};

const takes = (kind: "knock" | "stroke"): string[] => {
  const place = HAND + kind;
  if (!existsSync(place)) throw new Error("作り手の音がありません: " + place);
  return readdirSync(place)
    .filter((name) => name.endsWith(".wav"))
    .toSorted()
    .map((name) => place + "/" + name);
};

export const KNOCK_HZ = 155;

export const knocks = (options: { hz?: number; from?: number; to?: number } = {}): Stereo[] => {
  const files = takes("knock");
  const from = Math.floor((options.from ?? 0) * files.length);
  const to = Math.max(from + 1, Math.ceil((options.to ?? 1) * files.length));
  const semitones = options.hz === undefined ? 0 : 12 * Math.log2(options.hz / KNOCK_HZ);
  return files.slice(from, to).map((path) => pitched(sample(path), semitones));
};

export const cored = (snare: Stereo, options: { hz?: number; mixDb?: number; take?: number } = {}): Stereo => {
  const pool = knocks({ ...(options.hz === undefined ? {} : { hz: options.hz }), from: 0.5 });
  const core = pool[(options.take ?? 0) % pool.length]!;
  const level = Math.max(...[snare.left, snare.right].map((side) => side.reduce((top, value) => Math.max(top, Math.abs(value)), 0)));
  const out = stereo(Math.max(lengthOf(snare), lengthOf(core)));
  mixInto(out, snare, 0);
  mixInto(out, core, 0, { gain: level * db(options.mixDb ?? -9) });
  return out;
};

export const strokes = (options: { from?: number; to?: number } = {}): Stereo[] => {
  const files = takes("stroke");
  const from = Math.floor((options.from ?? 0) * files.length);
  const to = Math.max(from + 1, Math.ceil((options.to ?? 1) * files.length));
  return files.slice(from, to).map((path) => sample(path));
};

export const needle = (
  motion: Float32Array | Stereo,
  length: number,
  options: { seed?: string; exponent?: number; floor?: number } = {},
): Float32Array => {
  const path = toMono(motion);
  const pool = strokes({ from: 0.35 }).map((stroke) => toMono(stroke));
  const source = random(options.seed ?? "needle");
  const paper = stereo(length);
  let cursor = 0;
  while (cursor < length) {
    const stroke = source.pick(pool);
    const inner = stroke.slice(Math.floor(stroke.length * 0.15), Math.floor(stroke.length * 0.85));
    const rate = source.range(0.9, 1.12);
    const piece = fade(pitched(inner, 12 * Math.log2(rate)), 0.012, 0.012);
    mixInto(paper, piece, cursor, { gain: source.range(0.8, 1) });
    cursor += Math.max(480, piece.length - seconds(0.014));
  }
  const speed = new Float32Array(length);
  const ratio = (path.length - 2) / length;
  let top = 1e-9;
  for (let index = 0; index < length; index += 1) {
    const place = index * ratio;
    const whole = Math.floor(place);
    const now = path[whole]! + (path[whole + 1]! - path[whole]!) * (place - whole);
    const next = place + ratio;
    const nextWhole = Math.floor(next);
    const later = path[nextWhole]! + ((path[nextWhole + 1] ?? path[nextWhole]!) - path[nextWhole]!) * (next - nextWhole);
    speed[index] = Math.abs(later - now);
    if (speed[index]! > top) top = speed[index]!;
  }
  const up = 1 - Math.exp(-1 / (0.002 * SR));
  const down = 1 - Math.exp(-1 / (0.018 * SR));
  const exponent = options.exponent ?? 0.6;
  const floor = options.floor ?? 0.02;
  let held = 0;
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const wanted = speed[index]! / top;
    held += (wanted > held ? up : down) * (wanted - held);
    out[index] = paper.left[index]! * (floor + (1 - floor) * held ** exponent);
  }
  return out;
};

export const SEAT = -0.35;

export const seated = (audio: Float32Array | Stereo, options: { nearDb?: number; roomDb?: number } = {}): Stereo => {
  const dry = toMono(audio);
  const lasting = new Float32Array(dry.length + seconds(0.8));
  lasting.set(dry);
  const near = toStereo(lasting);
  const angle = ((SEAT + 1) * Math.PI) / 4;
  const out = stereo(near.left.length);
  const room = vault(near);
  const nearGain = db(options.nearDb ?? 0);
  const roomGain = db(options.roomDb ?? -12);
  for (let index = 0; index < out.left.length; index += 1) {
    out.left[index] = near.left[index]! * Math.cos(angle) * Math.SQRT2 * nearGain + room.left[index]! * roomGain;
    out.right[index] = near.right[index]! * Math.sin(angle) * Math.SQRT2 * nearGain + room.right[index]! * roomGain;
  }
  return out;
};

const WALLS = [
  [3.1, 0.82, -0.7], [4.7, 0.7, 0.55], [6.3, -0.64, 0.8], [8.9, 0.56, -0.35], [11.2, -0.5, 0.2], [14.6, 0.44, -0.9],
  [18.1, -0.4, 0.65], [21.7, 0.35, 0.05], [27.3, -0.3, -0.5], [33.8, 0.26, 0.9], [41.5, 0.22, -0.15], [52.4, -0.18, 0.4],
] as const;

let built: Stereo | undefined;

export const vaultImpulse = (): Stereo => {
  if (built !== undefined) return built;
  const decaySec = 0.62;
  const length = seconds(0.9);
  const make = (side: "left" | "right"): Float32Array => {
    const source = random("vault/" + side);
    const out = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      const rise = Math.min(1, Math.max(0, (sec - 0.006) / 0.03));
      out[index] = (source.next() * 2 - 1) * 0.05 * rise * 10 ** ((-3 * sec) / decaySec);
    }
    for (const [ms, gain, place] of WALLS) {
      const share = side === "left" ? Math.cos(((place + 1) * Math.PI) / 4) : Math.sin(((place + 1) * Math.PI) / 4);
      out[seconds(ms / 1000)]! += gain * share;
    }
    return out;
  };
  const shaped = (channel: Float32Array): Float32Array =>
    eq(lowpass(highpass(channel, 170, 12), 5200, 12), [
      { kind: "bell", hz: 310, db: 5, q: 2.2 },
      { kind: "bell", hz: 742, db: 3.5, q: 3 },
      { kind: "bell", hz: 2400, db: -3, q: 1 },
    ]);
  const response = { left: shaped(make("left")), right: shaped(make("right")) };
  let power = 0;
  for (let index = 0; index < length; index += 1) power += response.left[index]! ** 2 + response.right[index]! ** 2;
  built = scale(response, 1 / Math.sqrt(power / 2));
  return built;
};

export const vault = (audio: Float32Array | Stereo): Stereo => convolveStereo(audio, vaultImpulse());
