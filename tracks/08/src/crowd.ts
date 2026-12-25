import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  db,
  eq,
  fade,
  highpass,
  loopTo,
  lowpass,
  mixInto,
  normalize,
  pitched,
  random,
  sample,
  scale,
  SR,
  stereo,
  toMono,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS } from "./band.ts";

const SPEED = 343;
const PER_SQUARE_METRE = 2.2;
const FRONT = 4;

const feet = (): Float32Array[] =>
  readdirSync(join(ASSETS, "foot"))
    .filter((name) => name.endsWith(".wav"))
    .sort()
    .map((name) => toMono(sample(join(ASSETS, "foot", name))));

const grains = new Map<string, Float32Array>();

const grain = (all: readonly Float32Array[], which: number, detune: number, ring: number): Float32Array => {
  const key = [which, detune, ring].join("/");
  const known = grains.get(key);
  if (known !== undefined) return known;
  const source = pitched(all[which]!.slice(0, Math.round(0.3 * SR)), detune);
  const made = fade(lowpass(source, 15000 / (1 + ring * 1.15), 12), 0, 0.12);
  grains.set(key, made);
  return made;
};

export const landing = (people: number, seed: string, options: { tightMs?: number; weightDb?: number } = {}): Stereo => {
  const dice = random("landing" + seed);
  const all = feet();
  const area = people / PER_SQUARE_METRE;
  const deep = Math.sqrt(area / 1.4);
  const wide = deep * 1.4;
  const out = stereo(Math.round(SR * (0.6 + (deep * 1.3) / SPEED)));
  const tight = (options.tightMs ?? 14) / 1000;
  for (let person = 0; person < people; person += 1) {
    const across = dice.range(-wide / 2, wide / 2);
    const away = FRONT + dice.next() * deep;
    const distance = Math.hypot(across, away);
    const ring = Math.min(6, Math.floor(distance / 18));
    const body = grain(all, Math.floor(dice.next() * all.length), Math.round(dice.range(-3, 3)), ring);
    const start = Math.max(0, Math.round(((distance - FRONT) / SPEED + Math.abs(dice.gauss()) * tight) * SR));
    const gain = (FRONT / distance) ** 0.72 * dice.range(0.6, 1);
    const place = Math.sin(Math.atan2(across, away)) * 0.95;
    const angle = ((place + 1) * Math.PI) / 4;
    const left = gain * Math.cos(angle);
    const right = gain * Math.sin(angle);
    const end = Math.min(body.length, out.left.length - start);
    for (let index = 0; index < end; index += 1) {
      const value = body[index]!;
      out.left[start + index]! += value * left;
      out.right[start + index]! += value * right;
    }
  }
  const weighted = eq(out, [
    { kind: "lowShelf", hz: 120, db: options.weightDb ?? 4 },
    { kind: "bell", hz: 420, db: -2, q: 0.8 },
    { kind: "lowCut", hz: 28, slope: 12 },
  ]);
  return normalize(weighted, -1);
};

export const stamps = (grid: Grid, hits: ReadonlyArray<Hit & { people: number }>): Stereo => {
  const out = stereo(grid.length);
  const made = new Map<number, Stereo[]>();
  hits.forEach((hit, index) => {
    const pool = made.get(hit.people) ?? [0, 1].map((turn) => landing(hit.people, String(hit.people) + "/" + String(turn)));
    made.set(hit.people, pool);
    mixInto(out, pool[index % pool.length]!, grid.sample(hit.step), { gain: db((hit.vel - 1) * 24) });
  });
  return out;
};

export type Cue = { step: number; name: string; from?: number; sec: number; gainDb: number; inSec?: number; outSec?: number; pan?: number; loop?: boolean; semitones?: number };

export const cues = (grid: Grid, list: readonly Cue[], folder = "crowd"): Stereo => {
  const out = stereo(grid.length);
  for (const cue of list) {
    const source = sample(join(ASSETS, folder, cue.name + ".wav"));
    const from = Math.round((cue.from ?? 0) * SR);
    const length = Math.round(cue.sec * SR);
    const cut = { left: source.left.slice(from), right: source.right.slice(from) };
    const moved = cue.semitones === undefined ? cut : pitched(cut, cue.semitones);
    const long = cue.loop === true ? loopTo(moved, length, 0.6) : { left: moved.left.slice(0, length), right: moved.right.slice(0, length) };
    mixInto(out, fade(long, cue.inSec ?? 0.01, cue.outSec ?? 0.1), grid.sample(cue.step), { gain: db(cue.gainDb), pan: cue.pan ?? 0 });
  }
  return out;
};

export const widen = (audio: Stereo, ms = 17): Stereo => {
  const delay = Math.round((ms / 1000) * SR);
  const out = stereo(audio.left.length);
  for (let index = 0; index < out.left.length; index += 1) {
    const late = index >= delay ? audio.left[index - delay]! : 0;
    const later = index >= delay * 2.3 ? audio.right[Math.floor(index - delay * 2.3)]! : 0;
    out.left[index] = audio.left[index]! * 0.8 + later * 0.55;
    out.right[index] = late * 0.8 - later * 0.35 + audio.right[index]! * 0.25;
  }
  return out;
};

export const cupboard = (grid: Grid, hits: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const dice = random("cupboard");
  const names = readdirSync(join(ASSETS, "cup")).filter((name) => name.endsWith(".wav")).sort();
  const cups = names.map((name) => normalize(sample(join(ASSETS, "cup", name)), -3));
  for (const hit of hits) {
    const many = hit.vel > 0.75 ? 3 : hit.vel > 0.45 ? 2 : 1;
    for (let index = 0; index < many; index += 1) {
      const cup = cups[Math.floor(dice.next() * cups.length)]!;
      const tuned = pitched(cup, Math.round(dice.range(-5, 4)));
      mixInto(out, highpass(tuned, 500, 12), grid.sample(hit.step) + (index === 0 ? 0 : dice.range(0.004, 0.03)) * SR, {
        gain: db((hit.vel - 1) * 18 - index * 4),
        pan: dice.range(-0.8, 0.8),
      });
    }
  }
  return scale(out, 0.8);
};
