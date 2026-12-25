import {
  adsr,
  convolveStereo,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  impulse,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  reverse,
  scale,
  seconds,
  slice,
  SR,
  stereo,
  sum,
  toStereo,
  trimStart,
  width,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { decay, once, raw } from "./kit.ts";
import { arrival } from "./waves.ts";

export type Branch = "df" | "bc" | "ab";

const FS5 = hz(78);
const C5 = hz(72);
const ES5 = hz(75);

const bowed = (name: string, semitones: number, lengthSec: number): Stereo => {
  const source = pitched(trimStart(raw(name), -34), semitones);
  const length = Math.min(seconds(lengthSec), source.left.length);
  return fade(slice(source, 0, length), lengthSec * 0.22, lengthSec * 0.6);
};

export const iron = (branch: Branch): Stereo =>
  once("iron/" + branch, () => {
    if (branch === "ab") {
      const hung = pitched(trimStart(raw("iron-hung")), -0.38);
      const edge = pitched(trimStart(raw("iron-1")), -0.38 - 12);
      return normalize(
        eq(layer({ audio: hung, gainDb: 0 }, { audio: highpass(edge, 1400, 24), gainDb: -9 }), [
          { kind: "lowCut", hz: 380, slope: 24 },
          { kind: "bell", hz: ES5, db: 3, q: 6 },
          { kind: "highShelf", hz: 5000, db: -3 },
        ]),
        0,
      );
    }
    const low = pitched(trimStart(raw("iron-2")), branch === "df" ? -12.2 : -12.32);
    const spark = decay(highpass(pitched(trimStart(raw("iron-2")), -0.2), 2200, 24), [
      [0, 0],
      [40, -5],
      [160, -24],
      [300, -60],
    ]);
    return normalize(
      eq(layer({ audio: low, gainDb: 0 }, { audio: spark, gainDb: -10 }), [
        { kind: "lowCut", hz: 330, slope: 24 },
        { kind: "bell", hz: branch === "df" ? C5 : FS5, db: branch === "df" ? -9 : -11, q: 5 },
        { kind: "bell", hz: branch === "df" ? FS5 : C5, db: 2.5, q: 6 },
        { kind: "highShelf", hz: 6000, db: -4 },
      ]),
      0,
    );
  });

export const deep = (): Stereo =>
  once("deep", () => {
    const space = impulse("mantle", { decaySec: 6.5, dampHz: 1900, attackMs: 90, early: 5, lowCutHz: 260 });
    const dry = sum(iron("df"), stereo(seconds(8)));
    const tail = sum(scale(bowed("glass-fsharp", 0.09, 5.5), db(-9)), stereo(seconds(8)));
    const wet = convolveStereo(sum(scale(dry, db(-3)), tail), space);
    return normalize(sum(lowpass(dry, 5200, 12), scale(tail, db(-4)), scale(normalize(wet, 0), db(-7))), 0);
  });

export const pPrime = (degree: number): Stereo =>
  once("p-prime/" + degree.toFixed(1), () => {
    const wave = toStereo(normalize(fade(highpass(arrival(degree, 3.4), 90, 24), 0.0005, 2.2), 0));
    return sum(deep(), scale(wave, db(-9)));
  });

const short = (branch: Branch, ringSec: number): Stereo =>
  once(["short", branch, ringSec.toFixed(2)].join("/"), () =>
    decay(iron(branch), [
      [0, 0],
      [ringSec * 180, -5],
      [ringSec * 600, -20],
      [ringSec * 1000, -56],
    ]),
  );

const branchOf = (note: Note): Branch => (note.midi % 12 === 6 ? "df" : note.midi % 12 === 0 ? "bc" : "ab");

const SIDE: Record<Branch, number> = { df: 0, bc: 0.62, ab: -0.62 };

export const strikeIron = (
  grid: Grid,
  notes: readonly Note[],
  options: { ringSec: number | ((note: Note) => number); spread?: number; rangeDb?: number; pan?: (note: Note) => number },
): Stereo => {
  const out = stereo(grid.length);
  for (const note of notes) {
    const branch = branchOf(note);
    const ring = typeof options.ringSec === "number" ? options.ringSec : options.ringSec(note);
    const octave = note.midi - (branch === "df" ? 78 : branch === "bc" ? 72 : 75);
    const audio = octave === 0 ? short(branch, ring) : once(["octave", branch, octave, ring].join("/"), () => pitched(short(branch, ring), octave));
    mixInto(out, audio, grid.sample(note.step), {
      gain: db((Math.min(1, note.vel) - 1) * (options.rangeDb ?? 18)),
      pan: options.pan?.(note) ?? SIDE[branch] * (options.spread ?? 1),
    });
  }
  return out;
};

export const strikeDeep = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  for (const note of notes) {
    mixInto(out, pPrime(note.step / 16), grid.sample(note.step), { gain: db((Math.min(1, note.vel) - 1) * 14) });
  }
  return out;
};

export const inhale = (branch: Branch, lengthSec: number): Stereo =>
  once(["inhale", branch, lengthSec.toFixed(2)].join("/"), () => {
    const space = impulse("inhale", { decaySec: lengthSec * 0.9, dampHz: 3200, attackMs: 20, early: 0, lowCutHz: 300 });
    const wet = convolveStereo(sum(iron(branch), stereo(seconds(lengthSec))), space);
    return normalize(fade(reverse(slice(wet, 0, seconds(lengthSec))), lengthSec * 0.4, 0.004), 0);
  });

export const glassPad = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const zones = [
    { name: "glass-fsharp", midi: 77.91 },
    { name: "glass-eflat", midi: 75.21 },
    { name: "glass-bflat", midi: 82.57 },
  ] as const;
  notes.forEach((note, index) => {
    const zone = zones.reduce((best, item) => (Math.abs(item.midi - note.midi) < Math.abs(best.midi - note.midi) ? item : best));
    const source = once("glass/" + zone.name + String(note.midi), () => normalize(pitched(trimStart(raw(zone.name), -34), note.midi - zone.midi), 0));
    const length = Math.min(source.left.length, seconds(grid.sec(note.len) + 0.5));
    const shape = adsr({ attack: Math.min(1.2, grid.sec(note.len) * 0.4), decay: 0.5, sustain: 0.8, release: 0.5 }, length / SR - 0.5, length);
    mixInto(out, scale(slice(source, 0, length), shape), grid.sample(note.step), { gain: note.vel, pan: index % 2 === 0 ? -0.35 : 0.35 });
  });
  return out;
};

export { curve, drive, width };
