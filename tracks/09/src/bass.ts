import { clamp, db, fade, lengthOf, mixInto, playAsk, random, settle, SR, stereo, varispeed, type Grid, type Note, type Random, type Stereo } from "../../../common/src/index.ts";
import { cut, entriesOf, levelGain, type Entry } from "./bank.ts";
import { createPlayer } from "./human.ts";
import { quakeNote } from "./quake.ts";

export const pitchOf = (entry: Entry): number => (entry.midi ?? 0) + (entry.cents ?? 0) / 100;

export const phrasesOf = (notes: readonly Note[]): Note[][] => {
  const ordered = notes.toSorted((first, second) => first.step - second.step);
  const groups: Note[][] = [];
  for (const note of ordered) {
    const last = groups.at(-1);
    if (note.glide === true && last !== undefined) last.push(note);
    else groups.push([note]);
  }
  return groups;
};

const PIZZ_ZONES = ["Eb1", "G1", "Bb1", "D2", "F2", "A2", "C3", "E3", "G3", "A3"] as const;
const ROUNDS = ["a", "b", "c", "d"] as const;

export const pizzFor = (target: number, velocity: number, round: number): Entry => {
  const layer = velocity >= 0.7 ? "f" : velocity >= 0.42 ? "m" : "p";
  const table = entriesOf("pizz");
  const zones = PIZZ_ZONES.map((zone) => table.get("pizz/" + zone + "/" + layer + "/" + ROUNDS[round % 4]!) ?? table.get("pizz/" + zone + "/" + layer + "/a")!);
  return zones.reduce((best, entry) => (Math.abs(pitchOf(entry) - target) < Math.abs(pitchOf(best) - target) ? entry : best));
};

type Travel = { slideSec: number; scoopCents?: number; settleDepth?: number; settleDelaySec?: number };

export const speedsFor = (grid: Grid, group: readonly Note[], samplePitch: number, length: number, travel: Travel): Float32Array => {
  const start = grid.sec(group[0]!.step);
  const speeds = new Float32Array(length);
  const last = group.at(-1)!;
  const lastAt = grid.sec(last.step) - start;
  const sway = last.tag === "settle" ? settle(length, { depth: travel.settleDepth ?? 0.9, delaySec: lastAt + (travel.settleDelaySec ?? 0.05) }) : undefined;
  const scoop = (travel.scoopCents ?? 0) / 100;
  const moves = group.slice(1).map((note, order) => ({ arrive: grid.sec(note.step) - start + 0.012, by: note.midi - group[order]!.midi }));
  for (let index = 0; index < length; index += 1) {
    const time = index / SR;
    let pitch = group[0]!.midi;
    for (const { arrive, by } of moves) {
      const passed = clamp((time - (arrive - travel.slideSec)) / travel.slideSec, 0, 1);
      pitch += by * passed * passed * (3 - 2 * passed);
    }
    speeds[index] = 2 ** ((pitch - samplePitch - scoop * Math.exp(-time / 0.03) + (sway?.[index] ?? 0)) / 12);
  }
  return speeds;
};

export const pluck = (grid: Grid, notes: readonly Note[], options: { slideSec?: number; releaseSec?: number; rangeDb?: number; seed?: string } = {}): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/pluck/" + (options.seed ?? "main"));
  const player = createPlayer("pluck/" + (options.seed ?? "main"), { ms: 1.8, db: 0.9 });
  const release = options.releaseSec ?? 0.055;
  const range = options.rangeDb ?? 12;
  const groups = phrasesOf(notes);
  groups.forEach((group, order) => {
    const first = group[0]!;
    const last = group.at(-1)!;
    const following = groups[order + 1]?.[0];
    const from = grid.sec(first.step);
    const until = grid.sec(last.step + last.len);
    const limit = following === undefined ? Number.POSITIVE_INFINITY : grid.sec(following.step) - 0.004;
    const held = Math.min(until, limit) - from;
    const middle = group.reduce((total, note) => total + note.midi, 0) / group.length;
    const entry = pizzFor(middle, first.vel + source.gauss() * 0.05, player.take("pluck", 4));
    const tail = Math.min(release, Math.max(0.006, limit - from - held + 0.006));
    const length = Math.round((held + tail) * SR);
    const speeds = speedsFor(grid, group, pitchOf(entry), length, { slideSec: options.slideSec ?? 0.075, scoopCents: source.range(0, 14) });
    const body = fade(varispeed(cut("pizz", entry.key), speeds), 0.0008, tail);
    const late = player.lateSec(first.step);
    mixInto(out, body, (from + late) * SR, { gain: db((first.vel - 1) * range) * player.gain() * levelGain("pizz", entry.key, -16, 0.22) });
    for (const note of group.slice(1)) {
      const again = pizzFor(note.midi, note.vel * 0.75, player.take("pluck", 4));
      const span = Math.min(grid.sec(note.len), until - grid.sec(note.step));
      const touched = fade(varispeed(cut("pizz", again.key), new Float32Array(Math.round((span + tail) * SR)).fill(2 ** ((note.midi - pitchOf(again)) / 12))), 0.004, tail);
      mixInto(out, touched, (grid.sec(note.step) + late) * SR, { gain: db((note.vel - 1) * range - 3) * levelGain("pizz", again.key, -16, 0.22) });
    }
  });
  return out;
};

export const askOnBass = (grid: Grid, notes: readonly Note[]): Stereo => {
  let round = 0;
  return playAsk(
    grid,
    notes,
    0.35,
    ({ note, semitones, heldSec, length }) => {
      const entry = pizzFor(note.midi, 0.9, round);
      round += 1;
      const speeds = semitones.map((value) => 2 ** ((note.midi + value - pitchOf(entry)) / 12));
      const audio = varispeed(cut("pizz", entry.key), speeds);
      const gain = levelGain("pizz", entry.key, -14, 0.22);
      return fade({ left: audio.left.map((value) => value * gain), right: audio.right.map((value) => value * gain) }, 0.0008, Math.min(0.3, length / SR - heldSec * 0.7));
    },
    { depth: 0.8 },
  );
};

export const quakeLine = (grid: Grid, notes: readonly Note[], options: { releaseSec?: number; glideSec?: number } = {}): Stereo => {
  const out = stereo(grid.length);
  const ordered = notes.toSorted((first, second) => first.step - second.step);
  const release = options.releaseSec ?? 0.03;
  ordered.forEach((note, index) => {
    const before = ordered[index - 1];
    const following = ordered[index + 1];
    const from = grid.sec(note.step);
    const until = Math.min(from + grid.sec(note.len), following === undefined ? Number.POSITIVE_INFINITY : grid.sec(following.step) - 0.002);
    const joined = note.glide === true && before !== undefined && note.step - (before.step + before.len) < 0.6;
    const audio = quakeNote(note.midi, until - from, {
      attackSec: 0.004,
      releaseSec: release,
      ...(joined ? { fromMidi: before.midi, glideSec: options.glideSec ?? 0.07 } : {}),
      ...(note.tag === "settle" ? { settleDepth: 0.35 } : {}),
    });
    mixInto(out, audio, from * SR, { gain: db((note.vel - 1) * 8) });
  });
  return out;
};

const longEnough = (audio: Stereo, seconds: number): Stereo => {
  const wanted = Math.ceil(seconds * SR);
  const have = lengthOf(audio);
  if (have >= wanted) return audio;
  const head = Math.round(have * 0.32);
  const tail = Math.round(have * 0.82);
  const cross = Math.min(Math.round(0.12 * SR), Math.floor((tail - head) / 3));
  const out = stereo(wanted);
  const first = fade({ left: audio.left.slice(0, tail), right: audio.right.slice(0, tail) }, 0, cross / SR);
  const middle = fade({ left: audio.left.slice(head, tail), right: audio.right.slice(head, tail) }, cross / SR, cross / SR);
  mixInto(out, first, 0);
  for (let at = tail - cross; at < wanted; at += tail - head - cross) mixInto(out, middle, at);
  return out;
};


const arcoFor = (target: number, layer: string, bow: string, skip = 0): Entry => {
  const list = [...entriesOf("arco").values()].filter((entry) => entry.key.endsWith("/" + layer + "/" + bow));
  const usable = list.length === 0 ? [...entriesOf("arco").values()].filter((entry) => entry.key.endsWith("/f/down")) : list;
  return usable.toSorted((first, second) => Math.abs(pitchOf(first) - target) - Math.abs(pitchOf(second) - target))[Math.min(skip, usable.length - 1)]!;
};


type BowLayer = { layer: string; bow: string; cents: number; pan: number; gain: number; skip?: number; fromSec?: number };

export const bow = (
  grid: Grid,
  notes: readonly Note[],
  layers: readonly BowLayer[],
  options: { attackSec: number; releaseSec: number; slideSec?: number; settleDepth?: number; rangeDb?: number; choke?: boolean; seed: string },
): Stereo => {
  const out = stereo(grid.length);
  const source: Random = random("09/bow/" + options.seed);
  const groups = phrasesOf(notes);
  groups.forEach((group, order) => {
    const first = group[0]!;
    const last = group.at(-1)!;
    const following = options.choke === true ? groups.slice(order + 1).find((other) => other[0]!.step > first.step)?.[0] : undefined;
    const from = grid.sec(first.step);
    const until = Math.min(grid.sec(last.step + last.len), following === undefined ? Number.POSITIVE_INFINITY : grid.sec(following.step) - 0.003);
    const release = Math.min(options.releaseSec, following === undefined ? options.releaseSec : Math.max(0.008, grid.sec(following.step) - until + 0.006));
    const length = Math.round((until - from + release) * SR);
    const middle = group.reduce((total, note) => total + note.midi, 0) / group.length;
    for (const layer of layers) {
      const entry = arcoFor(middle, layer.layer, layer.bow, layer.skip ?? 0);
      const speeds = speedsFor(grid, group, pitchOf(entry) - layer.cents / 100, length, { slideSec: options.slideSec ?? 0.09, settleDepth: options.settleDepth ?? 0.9 });
      const raw = cut("arco", entry.key);
      const skip = Math.round((layer.fromSec ?? 0.05) * SR);
      const fastest = speeds.reduce((top, value) => Math.max(top, value), 0);
      const looped = longEnough({ left: raw.left.subarray(skip), right: raw.right.subarray(skip) }, (length / SR) * fastest + 0.05);
      const audio = fade(varispeed(looped, speeds), options.attackSec, release);
      if (last.tag === "swell") {
        for (let index = 0; index < length; index += 1) {
          const rise = db(-13 * (1 - Math.min(1, index / (length - release * SR))));
          audio.left[index]! *= rise;
          audio.right[index]! *= rise;
        }
      }
      mixInto(out, audio, (from + Math.max(0, source.gauss() * 0.0015)) * SR, {
        gain: layer.gain * db((first.vel - 1) * (options.rangeDb ?? 12)) * levelGain("arco", entry.key, -20, 0.3),
        pan: layer.pan,
      });
    }
  });
  return out;
};

