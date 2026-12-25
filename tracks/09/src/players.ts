import { clamp, db, fade, highpass, lengthOf, mixInto, normalize, random, SR, stereo, type Grid, type Hit, type Random, type Stereo } from "../../../common/src/index.ts";
import { createPlayer, type Human, type Player } from "./human.ts";

type Landing = "hit" | "swell";

const landings: Record<Landing, { hz: number; windowSec: number; searchSec: number; share: number }> = {
  hit: { hz: 500, windowSec: 0.001, searchSec: 0.06, share: 0.3 },
  swell: { hz: 1400, windowSec: 0.012, searchSec: 0.13, share: 0.72 },
};

const landed = { hit: new WeakMap<Float32Array, number>(), swell: new WeakMap<Float32Array, number>() };

export const attackSec = (audio: Stereo, landing: Landing = "hit"): number => {
  const known = landed[landing].get(audio.left);
  if (known !== undefined) return known;
  const { hz, windowSec, searchSec, share } = landings[landing];
  const hop = 12;
  const cells = Math.round((windowSec * SR) / hop);
  const frames = Math.min(lengthOf(audio), Math.round((searchSec + windowSec) * SR));
  const mono = highpass(Float32Array.from({ length: frames }, (_, index) => audio.left[index]! + audio.right[index]!), hz, 12);
  const energies = Array.from({ length: Math.max(1, Math.floor(frames / hop)) }, (_, cell) => {
    let total = 0;
    for (let index = cell * hop; index < (cell + 1) * hop; index += 1) total += mono[index]! ** 2;
    return total;
  });
  const levels = energies.slice(0, Math.max(1, energies.length - cells + 1)).map((_, cell) => Math.sqrt(energies.slice(cell, cell + cells).reduce((total, energy) => total + energy, 0)));
  const peak = Math.max(...levels);
  const found = ((Math.max(0, levels.findIndex((level) => level >= peak * share)) + cells / 2) * hop) / SR;
  landed[landing].set(audio.left, found);
  return found;
};

export const struck = (audio: Stereo, boostDb: number, holdSec: number, fallSec: number): Stereo => {
  const held = attackSec(audio) + holdSec;
  const top = db(boostDb);
  const change = (channel: Float32Array): Float32Array => channel.map((value, index) => value * (top + (1 - top) * clamp((index / SR - held) / fallSec, 0, 1)));
  return normalize({ left: change(audio.left), right: change(audio.right) }, -1);
};

export type Shot = {
  audio: Stereo;
  gain?: number;
  pan?: number;
  delaySec?: number;
  maxSec?: number;
  fadeSec?: number;
  align?: Landing;
};

type Moment = { index: number; source: Random; nextSec: number; take: Player["take"] };

export const shorten = (audio: Stereo, maxSec: number, fadeSec: number): Stereo => {
  const frames = Math.max(1, Math.round(maxSec * SR));
  if (frames >= lengthOf(audio)) return audio;
  return fade({ left: audio.left.slice(0, frames), right: audio.right.slice(0, frames) }, 0, Math.min(fadeSec, maxSec * 0.8));
};

export const placeShots = (
  grid: Grid,
  events: readonly Hit[],
  shotsOf: (hit: Hit, moment: Moment) => readonly Shot[],
  options: { rangeDb?: number; seed: string; human?: Human },
): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/" + options.seed);
  const player = createPlayer(options.seed, options.human);
  const range = options.rangeDb ?? 18;
  const ordered = events.toSorted((first, second) => first.step - second.step);
  ordered.forEach((hit, index) => {
    const following = ordered.slice(index + 1).find((other) => other.step > hit.step);
    const nextSec = following === undefined ? Number.POSITIVE_INFINITY : grid.sec(following.step - hit.step);
    const level = db((clamp(hit.vel, 0, 1) - 1) * range) * player.gain();
    const late = player.lateSec(hit.step);
    for (const shot of shotsOf(hit, { index, source, nextSec, take: player.take })) {
      const audio = shot.maxSec === undefined ? shot.audio : shorten(shot.audio, shot.maxSec, shot.fadeSec ?? 0.02);
      const early = shot.align === undefined ? 0 : attackSec(shot.audio, shot.align);
      mixInto(out, audio, (grid.sec(hit.step) + late + (shot.delaySec ?? 0) - early) * SR, {
        gain: level * (shot.gain ?? 1),
        pan: shot.pan ?? 0,
      });
    }
  });
  return out;
};

export const remember = <T>(make: (id: string) => T): ((id: string) => T) => {
  const known = new Map<string, T>();
  return (id) => {
    const found = known.get(id);
    if (found !== undefined) return found;
    const made = make(id);
    known.set(id, made);
    return made;
  };
};
