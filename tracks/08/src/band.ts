import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  clamp,
  db,
  drive,
  eq,
  highpass,
  lowpass,
  mixInto,
  pitched,
  random,
  sample,
  SETTLE_HZ,
  SR,
  stereo,
  toMono,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";

export const ASSETS = join(dirname(dirname(fileURLToPath(import.meta.url))), "assets");

const shelves = new Map<string, number[]>();

const pitchesOf = (folder: string): number[] => {
  const known = shelves.get(folder);
  if (known !== undefined) return known;
  const found = readdirSync(join(ASSETS, folder))
    .filter((name) => /^\d+\.wav$/u.test(name))
    .map((name) => Number(name.slice(0, -4)))
    .sort((first, second) => first - second);
  shelves.set(folder, found);
  return found;
};

const nearest = (folder: string, midi: number): number =>
  pitchesOf(folder).reduce((best, pitch) => (Math.abs(pitch - midi) < Math.abs(best - midi) ? pitch : best));

const mono = (folder: string, pitch: number): Float32Array => toMono(sample(join(ASSETS, folder, String(pitch) + ".wav")));

export const recorded = (folder: string, midi: number): { audio: Float32Array; pitch: number } => {
  const pitch = nearest(folder, midi);
  return { audio: mono(folder, pitch), pitch };
};

const lengthened = new Map<string, Float32Array>();

const sustained = (folder: string, pitch: number, sec: number): Float32Array => {
  const source = mono(folder, pitch);
  if (sec < 1.15) return source;
  const key = folder + "/" + String(pitch);
  const known = lengthened.get(key);
  if (known !== undefined && known.length >= sec * SR) return known;
  const from = Math.round(0.42 * SR);
  const to = Math.round(1.12 * SR);
  const blend = Math.round(0.16 * SR);
  const out = new Float32Array(Math.round((sec + 1) * SR));
  out.set(source.subarray(0, to));
  let place = to;
  while (place < out.length) {
    for (let index = 0; index < to - from + blend; index += 1) {
      const target = place - blend + index;
      if (target < 0 || target >= out.length) continue;
      const rise = index < blend ? Math.sin((index / blend) * (Math.PI / 2)) : 1;
      const kept = index < blend ? Math.cos((index / blend) * (Math.PI / 2)) : 0;
      out[target] = out[target]! * kept + source[from + index]! * rise;
    }
    place += to - from;
  }
  lengthened.set(key, out);
  return out;
};

export type Player = {
  folder: string;
  pan: number;
  lateMs?: number;
  cents?: number;
  borrow?: number;
  gainDb?: number;
  dark?: number;
};

type Shape = { at: (sec: number, held: number) => number; attackMs: number; releaseMs: number; sustain: number };

export const calming = (sec: number): number => 2 ** (-SETTLE_HZ * sec) * Math.sin(2 * Math.PI * SETTLE_HZ * sec);

const ARTICULATION: Record<string, Shape> = {
  settle: { at: (sec) => 0.75 * calming(sec), attackMs: 5, releaseMs: 75, sustain: 0.88 },
  stab: { at: () => 0, attackMs: 3, releaseMs: 45, sustain: 0.62 },
  crouch: { at: (sec) => -0.5 * Math.exp(-sec / 0.018), attackMs: 3, releaseMs: 40, sustain: 0.5 },
  scoop: { at: (sec) => (sec < 0.05 ? -1 : -Math.exp(-(sec - 0.05) / 0.022)), attackMs: 3, releaseMs: 55, sustain: 0.85 },
  rip: { at: (sec) => -5 * Math.exp(-sec / 0.026), attackMs: 2, releaseMs: 60, sustain: 0.95 },
  fall: {
    at: (sec, held) => (sec < held * 0.55 ? 0 : -9 * ((sec - held * 0.55) / (held * 0.45 + 0.09)) ** 1.6),
    attackMs: 3,
    releaseMs: 90,
    sustain: 0.8,
  },
  swell: {
    at: (sec) => 0.14 * clamp((sec - 0.5) / 0.6, 0, 1) * Math.sin(2 * Math.PI * 5.1 * sec),
    attackMs: 140,
    releaseMs: 160,
    sustain: 0.9,
  },
  hold: {
    at: (sec) => 0.16 * clamp((sec - 0.22) / 0.25, 0, 1) * Math.sin(2 * Math.PI * 5.4 * sec),
    attackMs: 6,
    releaseMs: 70,
    sustain: 0.86,
  },
  leap: {
    at: (sec) => -12 * Math.exp(-sec / 0.02) + 0.12 * clamp((sec - 0.2) / 0.2, 0, 1) * Math.sin(2 * Math.PI * 5.6 * sec),
    attackMs: 2,
    releaseMs: 26,
    sustain: 1,
  },
};

const tone = (note: Note, player: Player, heldSec: number): Float32Array => {
  const shape = ARTICULATION[note.tag ?? "stab"] ?? ARTICULATION["stab"]!;
  const wanted = note.midi + (player.borrow ?? 0);
  const pitch = nearest(player.folder, wanted);
  const length = Math.round((heldSec + shape.releaseMs / 1000) * SR);
  const base = note.midi - pitch + (player.cents ?? 0) / 100;
  const source = sustained(player.folder, pitch, (length / SR) * 2 ** (base / 12) * 1.05);
  const rate = new Float32Array(length);
  for (let index = 0; index < length; index += 1) rate[index] = 2 ** ((base + shape.at(index / SR, heldSec)) / 12);
  const body = varispeed(source, rate);
  const attack = (shape.attackMs / 1000) * SR;
  const held = heldSec * SR;
  const release = (shape.releaseMs / 1000) * SR;
  for (let index = 0; index < length; index += 1) {
    const rise = index < attack ? index / attack : 1;
    const settle = shape.sustain + (1 - shape.sustain) * Math.exp(-index / (0.06 * SR));
    const fall = index < held ? 1 : Math.cos(((index - held) / release) * (Math.PI / 2)) ** 2;
    body[index]! *= rise * settle * fall;
  }
  return lowpass(body, clamp((player.dark ?? 1) * (3200 + 11000 * note.vel ** 1.6), 1200, 18000), 12);
};

export const blow = (grid: Grid, notes: readonly Note[], players: readonly Player[]): Stereo => {
  const out = stereo(grid.length);
  players.forEach((player, seat) => {
    const loose = random("seat" + String(seat) + player.folder);
    for (const note of notes) {
      const late = ((player.lateMs ?? 0) + loose.range(-1.5, 2.5)) / 1000;
      const heldSec = Math.max(0.03, grid.sec(note.len));
      mixInto(out, tone(note, player, heldSec), grid.sample(note.step) + late * SR, {
        gain: db((note.vel - 1) * 16 + (player.gainDb ?? 0) + loose.range(-0.6, 0.6)),
        pan: player.pan,
      });
    }
  });
  return out;
};

export const bowed = (grid: Grid, notes: readonly Note[], options: { attackSec: number; releaseSec: number }): Stereo => {
  const out = stereo(grid.length);
  for (const note of notes) {
    const folder = note.midi < 62 ? "cello" : "violin";
    const pitch = nearest(folder, note.midi);
    const heldSec = grid.sec(note.len);
    const length = Math.round((heldSec + options.releaseSec) * SR);
    const played = pitched(sample(join(ASSETS, folder, String(pitch) + ".wav")), note.midi - pitch);
    for (const side of [played.left, played.right]) {
      for (let index = 0; index < side.length; index += 1) {
        const sec = index / SR;
        const rise = Math.sin(Math.min(1, sec / options.attackSec) * (Math.PI / 2)) ** 2;
        const fall = sec < heldSec ? 1 : index < length ? Math.cos(((sec - heldSec) / options.releaseSec) * (Math.PI / 2)) ** 2 : 0;
        side[index]! *= rise * fall;
      }
    }
    mixInto(out, played, grid.sample(note.step), { gain: db((note.vel - 1) * 16) });
  }
  return lowpass(out, 6000, 12);
};

export type Lean = { step: number; turn: number; end: number; from: number; to: number; vel: number };

export const lean = (grid: Grid, voice: Lean, players: readonly Player[]): Stereo => {
  const out = stereo(grid.length);
  const releaseSec = 0.6;
  const heldSec = grid.sec(voice.end - voice.step);
  const length = Math.round((heldSec + releaseSec) * SR);
  const turnSec = grid.sec(voice.turn - voice.step);
  const ramp = (sec: number, from: number, over: number): number => {
    const place = clamp((sec - from) / over, 0, 1);
    return place * place * (3 - 2 * place);
  };
  players.forEach((player, seat) => {
    const pitch = nearest(player.folder, voice.from + (player.borrow ?? 0));
    const base = voice.from - pitch + (player.cents ?? 0) / 100;
    const source = sustained(player.folder, pitch, length / SR + 0.6);
    const late = (player.lateMs ?? 0) / 1000;
    const rate = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      const passed = sec - turnSec;
      const half = ramp(passed, -0.09, 0.09);
      const whole = ramp(passed, 0.1, 0.12);
      const after = passed > 0.22 ? 0.4 * calming(passed - 0.22) : 0;
      rate[index] = 2 ** ((base + (voice.to - voice.from) * (half + whole) * 0.5 + after) / 12);
    }
    const body = lowpass(varispeed(source, rate), 5200 * (player.dark ?? 0.4), 12);
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      body[index]! *= ramp(sec, 0, 0.16) * (1 - ramp(sec, heldSec, releaseSec)) * (0.78 + 0.32 * ramp(sec, turnSec - 0.05, 0.3));
    }
    mixInto(out, body, grid.sample(voice.step) + late * SR, { gain: db((voice.vel - 1) * 16 + (player.gainDb ?? 0)), pan: player.pan + seat * 0 });
  });
  return out;
};

export const strum = (
  grid: Grid,
  chords: readonly Note[],
  options: { folder: string; spreadMs: number; ringMs: number; down?: boolean; pan?: number; tilt?: number; borrow?: number },
): Stereo => {
  const out = stereo(grid.length);
  const loose = random("strum" + options.folder);
  const groups = new Map<number, Note[]>();
  for (const note of chords) groups.set(note.step, [...(groups.get(note.step) ?? []), note]);
  for (const [step, group] of groups) {
    const ordered = group.toSorted((first, second) => (options.down === true ? first.midi - second.midi : second.midi - first.midi));
    ordered.forEach((note, index) => {
      const pitch = nearest(options.folder, note.midi + (options.borrow ?? 0));
      const heldSec = grid.sec(note.len) * 0.92;
      const ring = options.ringMs / 1000;
      const source = pitched(mono(options.folder, pitch), note.midi - pitch + loose.range(-0.03, 0.03));
      const length = Math.min(source.length, Math.round((heldSec + ring * 3) * SR));
      const body = source.slice(0, length);
      const held = heldSec * SR;
      for (let place = 0; place < length; place += 1) {
        if (place > held) body[place]! *= Math.exp(-(place - held) / (ring * SR));
      }
      const late = (index * options.spreadMs) / 1000 + loose.range(0, 0.0008);
      mixInto(out, body, grid.sample(step) + late * SR, {
        gain: db((note.vel - 1) * 18 + loose.range(-0.8, 0.8) - index * (options.tilt ?? 0.6)),
        pan: options.pan ?? 0,
      });
    });
  }
  return out;
};

export const pluck = (grid: Grid, notes: readonly Note[], options: { releaseMs?: number } = {}): Stereo => {
  const out = stereo(grid.length);
  const loose = random("pluck");
  const release = (options.releaseMs ?? 45) / 1000;
  for (const note of notes) {
    const pitch = nearest("upright", note.midi);
    const heldSec = grid.sec(note.len);
    const length = Math.round((heldSec + release) * SR);
    const from = note.glide === true ? -2 : 0;
    const rate = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      rate[index] = 2 ** ((note.midi - pitch + from * Math.exp(-index / (0.03 * SR))) / 12);
    }
    const body = varispeed(mono("upright", pitch), rate);
    for (let index = Math.round(heldSec * SR); index < length; index += 1) {
      body[index]! *= Math.cos(((index - heldSec * SR) / (release * SR)) * (Math.PI / 2)) ** 2;
    }
    mixInto(out, body, grid.sample(note.step), { gain: db((note.vel - 1) * 16 + loose.range(-0.5, 0.5)) });
  }
  return out;
};

const DRAWBARS = [
  [0.5, 0.55],
  [1.498, 0.35],
  [1, 1],
  [2, 0.75],
  [2.997, 0.4],
  [4, 0.3],
  [5.04, 0.12],
  [5.994, 0.16],
  [8, 0.2],
] as const;

export const organ = (grid: Grid, notes: readonly Note[], options: { click?: number; rotorHz?: number } = {}): Stereo => {
  const out = stereo(grid.length);
  const loose = random("organ");
  for (const note of notes) {
    const heldSec = grid.sec(note.len);
    const release = 0.012;
    const length = Math.round((heldSec + release) * SR);
    const body = new Float32Array(length);
    const base = 440 * 2 ** ((note.midi - 69) / 12);
    for (const [ratio, amount] of DRAWBARS) {
      const step = (2 * Math.PI * base * ratio) / SR;
      if (base * ratio > 9000) continue;
      const phase = ((grid.sample(note.step) * step) % (2 * Math.PI)) + ratio;
      for (let index = 0; index < length; index += 1) body[index]! += amount * Math.sin(phase + step * index);
    }
    const click = options.click ?? 0.5;
    for (let index = 0; index < length; index += 1) {
      const at = index / SR;
      const rise = Math.min(1, at / 0.003);
      const fall = at < heldSec ? 1 : Math.max(0, 1 - (at - heldSec) / release);
      const noise = at < 0.004 ? click * (loose.next() * 2 - 1) * (1 - at / 0.004) : 0;
      body[index] = (body[index]! * 0.3 + noise) * rise * fall;
    }
    mixInto(out, body, grid.sample(note.step), { gain: 0.35 * db((note.vel - 1) * 16) });
  }
  const rate = options.rotorHz ?? 6.7;
  const wide = drive(out, { shape: "tube", gainDb: 7, trimDb: -5, oversample: 2 });
  for (let index = 0; index < wide.left.length; index += 1) {
    const turn = Math.sin((2 * Math.PI * rate * index) / SR);
    wide.left[index]! *= 0.82 + 0.18 * turn;
    wide.right[index]! *= 0.82 - 0.18 * turn;
  }
  return wide;
};

export const amp = (audio: Stereo, options: { gainDb: number; bright?: number }): Stereo =>
  eq(
    lowpass(
      drive(highpass(eq(audio, [{ kind: "bell", hz: 850, db: -2, q: 0.9 }, { kind: "bell", hz: 2600, db: 4, q: 0.8 }]), 210, 24), {
        shape: "tube",
        gainDb: options.gainDb,
        trimDb: -options.gainDb * 0.6,
      }),
      options.bright ?? 6800,
      24,
    ),
    [{ kind: "bell", hz: 3400, db: 2.5, q: 1.1 }],
  );
