import {
  adsr,
  at,
  clip,
  comb,
  curve,
  db,
  drive,
  duck,
  eq,
  fade,
  highpass,
  hz,
  ladder,
  lowpass,
  mixInto,
  normalize,
  oscillate,
  pitched,
  play,
  random,
  sample,
  SAW,
  scale,
  seconds,
  settle,
  SETTLE_HZ,
  sine,
  slice,
  SR,
  squash,
  stereo,
  sum,
  svf,
  toMono,
  unison,
  vowel,
  width,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { gapAt } from "./earth.ts";
import { decay, once, raw } from "./kit.ts";
import { CLOSING, DROP2, paceOf } from "./score.ts";
import { quakeTable } from "./waves.ts";

const barOf = (step: number): number => Math.floor(step / 16);
const place = (step: number): number => ((step % 16) + 16) % 16;

export const sub = (grid: Grid, notes: readonly Note[]): Stereo => {
  const ordered = notes.toSorted((first, second) => first.step - second.step);
  const out = stereo(grid.length);
  let phase = 0;
  ordered.forEach((note, order) => {
    const before = ordered[order - 1];
    const next = ordered[order + 1];
    const start = grid.sample(note.step);
    const held = grid.sample(note.step + note.len) - start;
    const slid = note.glide === true && before !== undefined;
    const joins = next?.glide === true && next.step - (note.step + note.len) < 0.05;
    const release = joins ? 0 : seconds(0.02);
    const attack = slid ? 1 : seconds(0.004);
    const frequency = hz(note.midi);
    const from = slid ? hz(before.midi) : frequency;
    const slideSec = from > frequency ? 0.075 : 0.05;
    const dive = !slid && place(note.step) < 0.5;
    if (!slid) phase = 0;
    const shake = note.tag === "settle" ? settle(held + release, { depth: 1.3, delaySec: 0.03 }) : undefined;
    const second = frequency < 40 ? 0.27 : 0.14;
    const third = frequency < 40 ? 0.11 : 0.05;
    const level = 0.9 * (0.72 + 0.28 * note.vel) * (frequency < 36 ? 1.06 : frequency > 60 ? 0.8 : 1);
    for (let index = 0; index < held + release; index += 1) {
      const sec = index / SR;
      const glide = Math.exp(-sec / (slideSec / 3));
      const pitch = slid ? frequency * (from / frequency) ** glide : frequency * (1 + (dive ? 0.9 * Math.exp(-sec / 0.016) : 0.1 * Math.exp(-sec / 0.01)));
      phase += (pitch * (shake === undefined ? 1 : 2 ** (shake[index]! / 12))) / SR;
      const rise = Math.min(1, index / attack);
      const fall = index < held ? 1 : 1 - (index - held) / Math.max(1, release);
      const tone = Math.sin(2 * Math.PI * phase) + second * Math.sin(4 * Math.PI * phase + 0.6) + third * Math.sin(6 * Math.PI * phase);
      const value = Math.tanh(tone * 1.35) * 0.95 * level * rise * fall;
      const at2 = start + index;
      if (at2 >= out.left.length) break;
      out.left[at2]! += value;
      out.right[at2]! += value;
    }
  });
  return out;
};

const DEGREES_1 = [33, 42, 51, 58, 66, 76, 85, 94] as const;
const DEGREES_2 = [144, 146, 149, 151, 154, 161, 168, 171] as const;

export const openness = (bar: number): number => {
  const points: ReadonlyArray<readonly [number, number]> = [
    [20, 0.05],
    [30, 0.3],
    [32, 0.45],
    [48, 0.55],
    [52, 0.62],
    [64, 0.7],
    [80, 0.72],
    [98, 0.95],
    [144, 0.85],
    [160, 0.95],
    [180, 1],
  ];
  const next = points.findIndex(([edge]) => edge > bar);
  if (next <= 0) return points.at(next === 0 ? 0 : -1)?.[1] ?? 0.5;
  const [fromBar, from] = points[next - 1]!;
  const [toBar, to] = points[next]!;
  return from + ((to - from) * (bar - fromBar)) / (toBar - fromBar);
};

const growl = (note: Note, frequency: number, heldSec: number, length: number): Stereo => {
  const bar = barOf(note.step);
  const second = bar >= DROP2;
  const open = paceOf(bar) > 1 ? 0.5 + 0.06 * (bar - CLOSING) : openness(bar);
  const step = place(note.step);
  const long = heldSec > 0.3;
  const table = second
    ? quakeTable(DEGREES_2, { whiten: 0.55, tilt: 0.25 })
    : quakeTable(DEGREES_1, { whiten: 0.45, tilt: 0.35 });
  const progress = second ? (bar - DROP2) / 36 : (bar - 32) / 66;
  const source = random("growl/" + String(note.step));

  const pitch = new Float32Array(length);
  const index1 = new Float32Array(length);
  const position = new Float32Array(length);
  const period = Math.max(0.55, gapAt(bar).core ?? (second ? 2 : 4)) * paceOf(bar) * (15 / 174);
  const wobble = new Float32Array(length);
  const settling = note.tag === "settle";
  const shake = settling ? settle(length, { depth: 1.3, delaySec: 0.03 }) : undefined;
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    pitch[index] = frequency * (1 + 0.5 * Math.exp(-sec / 0.007)) * (shake === undefined ? 1 : 2 ** (shake[index]! / 12));
    index1[index] = (second ? 0.5 : 0.34) * (0.35 + 0.65 * Math.exp(-sec / 0.11)) * (0.7 + 0.6 * open);
    position[index] = Math.max(0, Math.min(1, progress + 0.1 * Math.sin(2 * Math.PI * sec * 1.45)));
    const phase = sec / period;
    const turn = phase - Math.floor(phase);
    const pulse = Math.exp(-turn * 2.6) * (long ? Math.max(0.55, 0.93 ** Math.floor(phase)) : 1);
    const reach = Math.min(1, sec / Math.max(0.01, heldSec));
    const swell = long ? Math.sin(Math.PI * Math.max(0, Math.min(1, (reach - 0.28) / 0.72)) ** 1.35) ** 2 : 0;
    const turns = Math.max(0, sec - 0.03) * SETTLE_HZ;
    wobble[index] = settling
      ? 0.5 + 0.5 * 2 ** (-turns * 0.6) * Math.cos(2 * Math.PI * turns)
      : period > heldSec
        ? 0.55 * Math.exp(-sec / 0.12) + 0.95 * swell
        : pulse;
  }
  const ratio = second ? Math.SQRT2 : 1;
  const modulator = sine(pitch.map((value) => value * ratio), length);
  const modulator2 = sine(pitch, length, { phase: 0.25 });
  const phaseMod = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    phaseMod[index] = index1[index]! * (second ? 0.55 * modulator[index]! + 0.45 * modulator2[index]! : modulator[index]!);
  }
  const voice = (cents: number, phase: number): Float32Array =>
    oscillate(
      table,
      pitch.map((value) => value * 2 ** (cents / 1200)),
      length,
      { phase, position, phaseMod },
    );
  const center = voice(0, 0);
  const left = voice(-8, 0.11);
  const right = voice(8, 0.23);
  const saw = oscillate(SAW, pitch, length, { phase: source.next() * 0.1 });
  const raw2: Stereo = { left: new Float32Array(length), right: new Float32Array(length) };
  for (let index = 0; index < length; index += 1) {
    const middle = 0.18 * center[index]! + 0.16 * saw[index]!;
    raw2.left[index] = middle + 0.17 * left[index]!;
    raw2.right[index] = middle + 0.17 * right[index]!;
  }
  const floor = 150 * 2 ** (open * 1.1);
  const peak = 480 * 2 ** (open * 2.1) * (step < 0.5 ? 1.25 : step > 12.5 ? 1.1 : 1) * (0.75 + 0.25 * note.vel);
  const cutoff = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const snap = Math.exp(-sec / 0.055);
    const body = wobble[index]!;
    cutoff[index] = settling ? floor * ((1.5 * peak) / floor) ** body : floor + (peak - floor) * (0.6 * snap + (long ? 0.62 : 0.22) * body);
  }
  const driven = drive(raw2, { shape: "tube", gainDb: 11 + 4 * open, bias: 0.12, oversample: 4, trimDb: -3 });
  const filtered = ladder(driven, cutoff, { resonance: 0.32, drive: 1.3 });
  const morph = new Float32Array(length);
  for (let index = 0; index < length; index += 1) morph[index] = Math.min(1, wobble[index]! * (0.45 + 0.5 * open));
  const talk = vowel(driven, "u", second ? "e" : "a", morph, 0.7);
  const mixed: Stereo = { left: new Float32Array(length), right: new Float32Array(length) };
  const talkLevel = 0.32 + 0.35 * open;
  for (let index = 0; index < length; index += 1) {
    mixed.left[index] = filtered.left[index]! + talkLevel * talk.left[index]!;
    mixed.right[index] = filtered.right[index]! + talkLevel * talk.right[index]!;
  }
  const amp = adsr({ attack: 0.003, decay: long ? 0.5 : 0.12, sustain: long ? 0.72 : 0.55, release: 0.035, bend: 3 }, heldSec, length);
  return scale(mixed, amp);
};

export const midBass = (grid: Grid, notes: readonly Note[]): Stereo =>
  play(grid, notes, 0.05, ({ note, frequency, heldSec, length }) => growl(note, frequency, heldSec, length));

export const centered = (audio: Stereo, belowHz: number): Stereo => {
  const length = audio.left.length;
  const side = new Float32Array(length);
  for (let index = 0; index < length; index += 1) side[index] = 0.5 * (audio.left[index]! - audio.right[index]!);
  const wide = highpass(side, belowHz, 24);
  const out = stereo(length);
  for (let index = 0; index < length; index += 1) {
    const middle = 0.5 * (audio.left[index]! + audio.right[index]!);
    out.left[index] = middle + wide[index]!;
    out.right[index] = middle - wide[index]!;
  }
  return out;
};

export const midInsert = (audio: Stereo, grid: Grid, kicks: readonly Hit[], snares: readonly Hit[]): Stereo => {
  const low = highpass(centered(audio, 230), 112, 24);
  const pressed = squash(drive(low, { shape: "soft", gainDb: 4, trimDb: -1 }), { amount: 0.45, crossovers: [260, 1800] });
  const tuned = eq(pressed, [
    { kind: "bell", hz: 210, db: 1, q: 1 },
    { kind: "bell", hz: 600, db: 1, q: 0.6 },
    { kind: "bell", hz: 1700, db: 4, q: 0.7 },
    { kind: "highShelf", hz: 4500, db: 4 },
    { kind: "highCut", hz: 13000, slope: 12 },
  ]);
  const held = clip(tuned, { ceilingDb: -9, softness: 0.6, oversample: 2 });
  const ducked = scale(held, duck(grid, kicks, { depthDb: 5, holdMs: 30, releaseMs: 70 }));
  return scale(ducked, duck(grid, snares, { depthDb: 4, holdMs: 30, releaseMs: 80 }));
};

const TUNED = ["creak-twist", "creak-door", "creak-front"] as const;
const CREAK_AT = [1.1, 0.25, 3.2] as const;

const follow = (audio: Float32Array): Float32Array => {
  const out = new Float32Array(audio.length);
  const attack = 1 - Math.exp(-1 / (0.0015 * SR));
  const release = 1 - Math.exp(-1 / (0.02 * SR));
  let level = 0;
  let high = 1e-6;
  for (let index = 0; index < out.length; index += 1) {
    const value = Math.abs(audio[index]!);
    level += (value > level ? attack : release) * (value - level);
    out[index] = level;
    high = Math.max(high, level);
  }
  for (let index = 0; index < out.length; index += 1) out[index]! /= high;
  return out;
};

export const creakGrowl = (index: number, frequency: number, lengthSec: number, second = false): Stereo =>
  once(["creak", index % TUNED.length, frequency.toFixed(1), lengthSec.toFixed(2), second].join("/"), () => {
    const name = TUNED[index % TUNED.length] ?? "creak-twist";
    const from = CREAK_AT[index % CREAK_AT.length] ?? 0;
    const source = toMono(slice(raw(name), seconds(from), seconds(from + lengthSec * 0.8)));
    const slowed = pitched(highpass(source, 200, 24), -4);
    const cut = normalize(slowed.slice(0, seconds(lengthSec)), 0);
    const length = cut.length;
    const glide = curve([[0, frequency * 0.9], [lengthSec * 0.3, frequency], [lengthSec * 0.75, frequency], [lengthSec, frequency * 0.8]], length);
    const ringing = comb(cut, glide, { feedback: 0.93, dampingHz: 2600, mix: 0.92 });
    const octave = comb(cut, glide.map((value) => value * 2.004), { feedback: 0.9, dampingHz: 3400, mix: 0.92 });
    const both = new Float32Array(length);
    for (let at2 = 0; at2 < length; at2 += 1) both[at2] = ringing[at2]! + 0.6 * octave[at2]!;
    const dirty = drive(normalize(both, 0), { shape: "tanh", gainDb: 14, oversample: 4, trimDb: -2 });
    const filter = curve([[0, 500], [lengthSec * 0.3, 1700], [lengthSec * 0.7, 1000], [lengthSec, 300]], length);
    const wood = normalize(highpass(ladder(dirty, filter, { resonance: 0.25 }), 110, 24), 0);

    const grip = follow(cut);
    const table = second ? quakeTable(DEGREES_2, { whiten: 0.55, tilt: 0.25 }) : quakeTable(DEGREES_1, { whiten: 0.45, tilt: 0.35 });
    const place2 = new Float32Array(length);
    const mod = sine(glide.map((value) => value * (second ? Math.SQRT2 : 2)), length);
    const phaseMod = new Float32Array(length);
    const cutoff = new Float32Array(length);
    const amp = new Float32Array(length);
    for (let at2 = 0; at2 < length; at2 += 1) {
      const open = grip[at2]!;
      place2[at2] = 0.2 + 0.6 * (at2 / length);
      phaseMod[at2] = (0.15 + 0.55 * open) * mod[at2]!;
      cutoff[at2] = 170 + 2600 * open ** 1.4;
      amp[at2] = 0.35 + 0.65 * open ** 0.7;
    }
    const left = oscillate(table, glide.map((value) => value * 2 ** (-9 / 1200)), length, { position: place2, phaseMod });
    const right = oscillate(table, glide.map((value) => value * 2 ** (9 / 1200)), length, { position: place2, phaseMod, phase: 0.2 });
    const throat = drive({ left: scale(left, 0.4), right: scale(right, 0.4) }, { shape: "tube", gainDb: 14, bias: 0.15, trimDb: -4 });
    const spoken = scale(ladder(throat, cutoff, { resonance: 0.45, drive: 1.4 }), amp);
    const low = highpass(normalize(spoken, 0), 100, 24);
    const mixed = stereo(length);
    for (let at2 = 0; at2 < length; at2 += 1) {
      mixed.left[at2] = 0.8 * low.left[at2]! + 0.42 * wood[at2]!;
      mixed.right[at2] = 0.8 * low.right[at2]! + 0.42 * wood[at2]!;
    }
    const pressed = squash(fade(mixed, 0.006, 0.04), { amount: 0.5, crossovers: [300, 2000] });
    return normalize(clip(normalize(pressed, 3), { ceilingDb: 0, softness: 0.5 }), 0);
  });

export { at, clip, db, decay, hz, lowpass, mixInto, sample, stereo, sum, svf, unison, width };
