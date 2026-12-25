import { fileURLToPath } from "node:url";
import {
  adsr,
  clip,
  curve,
  db,
  drive,
  eq,
  highpass,
  ladder,
  lerp,
  lowpass,
  normalize,
  oscillate,
  phaser,
  random,
  rmsDb,
  scale,
  settle,
  SETTLE_HZ,
  settled,
  settledGain,
  sine,
  slice,
  SR,
  squash,
  stereo,
  sum,
  tableFrom,
  toMono,
  toStereo,
  trimStart,
  unison,
  varispeed,
  vowel,
  width,
  type AskVoice,
  type Stereo,
  type Wavetable,
} from "../../../common/src/index.ts";
import { asset, F1, F2, once, tune } from "./kit.ts";
import type { Blast, Growl, Opening } from "./plan.ts";
import { flatten, readTremor, trackPitch } from "./material/iceberg.ts";

export const iceberg = (): Float32Array =>
  once("iceberg", () => {
    const tremor = readTremor(fileURLToPath(new URL("../assets/iceberg/tremor.wav", import.meta.url)));
    return normalize(flatten(tremor, trackPitch(tremor, 66, 138.4)), -1);
  });

const CYCLE = SR / F1;
const SIZE = 2048;
const AVERAGED = 8;

const cycleAt = (audio: Float32Array, sec: number): Float64Array => {
  const first = Math.round((sec * SR) / CYCLE);
  const out = new Float64Array(SIZE);
  for (let turn = 0; turn < AVERAGED; turn += 1) {
    for (let index = 0; index < SIZE; index += 1) {
      const position = (first + turn + index / SIZE) * CYCLE;
      const whole = Math.floor(position);
      out[index]! += lerp(audio[whole] ?? 0, audio[whole + 1] ?? 0, position - whole) / AVERAGED;
    }
  }
  let real = 0;
  let imaginary = 0;
  out.forEach((value, index) => {
    real += value * Math.cos((2 * Math.PI * index) / SIZE);
    imaginary += value * Math.sin((2 * Math.PI * index) / SIZE);
  });
  const turned = Math.round((Math.atan2(-real, imaginary) / (2 * Math.PI)) * SIZE);
  const power = Math.sqrt(out.reduce((total, value) => total + value * value, 0) / SIZE);
  return Float64Array.from({ length: SIZE }, (_, index) => (out[(((index + turned) % SIZE) + SIZE) % SIZE]! / power) * 0.5);
};

const FRAMES = [8.2, 10.4, 13.1, 26.5, 34.2, 38.6, 47.4, 56.2, 57.6, 61.8, 66.5, 69.4] as const;

export const icebergTable = (): Wavetable =>
  once("iceberg-table", () => {
    const audio = iceberg();
    return tableFrom(...FRAMES.map((sec) => cycleAt(audio, sec)));
  });

const SETTLE_DEPTH = 1.3;

export const settling = (length: number): Float32Array => settled(F1, length, { depth: SETTLE_DEPTH });

const wobbled = <T extends Float32Array | Stereo>(source: T, length: number): T =>
  varispeed(source, settle(length, { depth: SETTLE_DEPTH }).map((value) => 2 ** (value / 12)));

const swung = (opening: Float32Array, octaves: number): Float32Array => {
  const move = settle(opening.length, { depth: octaves });
  return opening.map((value, index) => value * 2 ** move[index]!);
};

const leveled = (source: Stereo, heldSec: number, wantedDb: number): Stereo => {
  const reach = Math.min(source.left.length, Math.round(heldSec * 0.7 * SR));
  const loud = clip(scale(source, db(wantedDb - rmsDb(source, 0, reach))), { ceilingDb: -1, softness: 0.45 });
  return clip(scale(loud, db(wantedDb - rmsDb(loud, 0, reach))), { ceilingDb: -0.3, softness: 0.3 });
};

type GrowlShape = {
  from: string;
  to: string;
  morph: ReadonlyArray<readonly [number, number, number?]>;
  table: readonly [number, number];
  foldDb: readonly [number, number];
  fm: number;
  fmRatio: number;
  raw: number;
  sharpness: number;
  teeth: ReadonlyArray<readonly [number, number, number?]>;
};

const bite = (tone: Float32Array, options: { fromHz: number; gainDb: number; opening: Float32Array }): Float32Array => {
  const edge = drive(normalize(highpass(tone, options.fromHz, 24), 0), { shape: "hard", gainDb: options.gainDb, oversample: 8 });
  return lowpass(highpass(edge, options.fromHz * 1.6, 12), options.opening, 24);
};

const bitten = (tone: Stereo): Stereo => ({
  left: bite(tone.left, { fromHz: 600, gainDb: 12, opening: new Float32Array(tone.left.length).fill(12000) }),
  right: bite(tone.right, { fromHz: 600, gainDb: 12, opening: new Float32Array(tone.right.length).fill(12000) }),
});

const GROWLS: Record<Growl, GrowlShape> = {
  ooh: { from: "u", to: "o", morph: [[0, 1], [0.5, 0.1], [1, 0.5]], table: [0.1, 0.45], foldDb: [15, 7], fm: 0.1, fmRatio: 1, raw: 0.5, sharpness: 0.8, teeth: [[0, 6500], [0.18, 2600, -2], [1, 1300]] },
  aah: { from: "o", to: "a", morph: [[0, 0], [0.35, 1], [1, 0.25]], table: [0.7, 0.4], foldDb: [12, 16], fm: 0.16, fmRatio: 2, raw: 0.6, sharpness: 0.9, teeth: [[0, 1500], [0.35, 9000, 1], [1, 2600]] },
  yei: { from: "u", to: "e", morph: [[0, 0], [0.55, 1], [1, 0.9]], table: [0.3, 0.95], foldDb: [9, 19], fm: 0.22, fmRatio: 3, raw: 0.4, sharpness: 1, teeth: [[0, 1100], [0.5, 11000, 1.5], [1, 7000]] },
  low: { from: "a", to: "u", morph: [[0, 0], [0.7, 1], [1, 1]], table: [0.9, 0.05], foldDb: [18, 4], fm: 0.12, fmRatio: 1, raw: 0.7, sharpness: 0.8, teeth: [[0, 9000], [0.45, 2200, -2], [1, 800]] },
  moan: { from: "a", to: "o", morph: [[0, 0], [0.6, 0.8], [1, 1]], table: [0.6, 0.2], foldDb: [17, 9], fm: 0.14, fmRatio: 1, raw: 0.8, sharpness: 0.9, teeth: [[0, 8000], [0.35, 3600, -1], [1, 1100]] },
};

export const growl = (kind: Growl, heldSec: number, take: number): Stereo =>
  once(["growl", kind, heldSec.toFixed(4), take].join("/"), () => {
    const plan = GROWLS[kind];
    const release = 0.05;
    const length = Math.round((heldSec + release) * SR);
    const source = random("growl/" + kind + "/" + String(take));
    const audio = iceberg();
    const settles = kind === "moan";
    const pitch = settles ? settling(length) : F1;
    const across = (points: ReadonlyArray<readonly [number, number, number?]>): Float32Array =>
      curve(points.map(([at, value, bend]) => [at * heldSec, value, bend ?? 0]), length);
    const shake = settle(length, { depth: 0.6 });
    const side = (offset: number): Float32Array => {
      const wander = source.range(-0.06, 0.06);
      const position = across([[0, plan.table[0] + wander], [1, plan.table[1] + wander]]);
      const wheel = scale(sine(F1 * plan.fmRatio, length, { phase: offset }), across([[0, plan.fm], [0.4, plan.fm * 0.6], [1, plan.fm * 0.2]]));
      const tone = oscillate(icebergTable(), pitch, length, { position, phaseMod: wheel });
      const start = Math.round(source.range(8, 68) * F1) * CYCLE;
      const piece = audio.slice(Math.round(start), Math.round(start) + length + 4800);
      const raw = settles ? wobbled(piece, length) : piece;
      const mixed = new Float32Array(length);
      for (let index = 0; index < length; index += 1) mixed[index] = tone[index]! * 0.8 + (raw[index] ?? 0) * plan.raw;
      const folded = drive(mixed, { shape: "fold", gainDb: across([[0, plan.foldDb[0]], [1, plan.foldDb[1]]]), oversample: 8 });
      const morph = across(plan.morph);
      const mouth = vowel(folded, plan.from, plan.to, settles ? morph.map((value, index) => Math.max(0, Math.min(1, value - shake[index]!))) : morph, plan.sharpness);
      const bed = lowpass(folded, 900, 12);
      const joined = new Float32Array(length);
      const teeth = across(plan.teeth);
      const edge = bite(folded, { fromHz: 520, gainDb: 14, opening: settles ? swung(teeth, 1.4) : teeth });
      for (let index = 0; index < length; index += 1) joined[index] = mouth[index]! * 1.3 + bed[index]! * 0.35 + edge[index]! * 0.55;
      return drive(joined, { shape: "tanh", gainDb: 6 });
    };
    const wide = { left: side(0), right: side(0.07) };
    const low = toStereo(lowpass(toMono(wide), 220, 24));
    const packed = squash(sum(low, highpass(wide, 220, 24)), { amount: 0.6, crossovers: [220, 2400], downDb: -20, upDb: -30, timeScale: 0.6 });
    const toned = eq(packed, [
      { kind: "lowCut", hz: 78, slope: 24 },
      { kind: "bell", hz: 320, db: -3, q: 1 },
      { kind: "highShelf", hz: 1800, db: 4 },
      { kind: "highCut", hz: 14000, slope: 12 },
    ]);
    const envelope = adsr({ attack: 0.003, decay: heldSec * 0.9, sustain: 0.62, release, bend: 2 }, heldSec, length);
    const moved = settles ? scale(toned, settledGain(length, { depthDb: 6 })) : toned;
    return leveled(scale(normalize(moved, 0), envelope), heldSec, -9);
  });

const mouthful = (openings: readonly Opening[], stepSec: number, length: number): Float32Array => {
  const out = new Float32Array(length);
  let held = 0;
  openings.forEach(({ at, bright }, index) => {
    const from = Math.round(at * stepSec * SR);
    const next = openings[index + 1];
    const gap = ((next?.at ?? at + 6) - at) * stepSec;
    const until = next === undefined ? length : Math.round(next.at * stepSec * SR);
    const attack = 0.012;
    const hold = Math.min(0.13, gap * 0.38);
    const fall = Math.min(0.24, gap * 0.34);
    const start = held;
    for (let position = from; position < until && position < length; position += 1) {
      const sec = (position - from) / SR;
      const shape = sec < attack ? Math.sin(((sec / attack) * Math.PI) / 2) ** 2 : sec < hold ? 1 : Math.exp(-(((sec - hold) / fall) ** 1.4));
      held = sec < attack ? start + (bright - start) * shape : bright * shape;
      out[position] = held;
    }
  });
  return out;
};

const settleAt = (index: number, delaySec: number): number => {
  const turns = (index / SR - delaySec) * SETTLE_HZ;
  return turns < 0 ? 0 : 2 ** -turns * Math.sin(2 * Math.PI * turns);
};

const SHUT_HZ = 175;
const OPEN_RATIO = 48;

export const sway = (openings: readonly Opening[], heldSec: number, stepSec: number, take: number, settles: boolean): Stereo =>
  once(["sway", openings.map(({ at, bright }) => String(at) + "-" + String(bright)).join("_"), heldSec.toFixed(4), take, settles].join("/"), () => {
    const release = 0.04;
    const length = Math.round((heldSec + release) * SR);
    const source = random("sway/" + String(take));
    const delaySec = (openings[openings.length - 1]?.at ?? 0) * stepSec;
    const pitch = settles ? settled(F1, length, { depth: SETTLE_DEPTH, delaySec }) : new Float32Array(length).fill(F1);
    const drift = source.range(0, 1);
    const position = Float32Array.from({ length }, (_, index) => 0.5 + 0.45 * Math.sin(2 * Math.PI * (drift + index / SR / 5.2)));
    const reese = unison(icebergTable(), pitch, length, { voices: 5, cents: 26, spread: 0.9, seed: "sway/" + String(take), position });
    const start = Math.round(source.range(8, 66) * F1) * CYCLE;
    const berg = varispeed(iceberg().slice(Math.round(start), Math.round(start) + length + 9600), pitch.map((value) => value / F1));
    const raw = highpass(sum(scale(reese, 0.8), scale(toStereo(berg), 0.5)), 70, 24);
    const folded = drive(raw, { shape: "fold", gainDb: 11, oversample: 8 });
    const thick = squash(sum(folded, scale(bitten(folded), 0.5)), { amount: 0.6, crossovers: [220, 2200], downDb: -20, upDb: -30, timeScale: 0.5 });
    const turning = Float32Array.from({ length }, (_, index) => 700 * 3.4 ** Math.sin(2 * Math.PI * (drift + index / SR / 2.9)));
    const swirled = phaser(normalize(thick, -3), { center: turning, stages: 6, feedback: 0.45, mix: 0.4 });
    const mouth = mouthful(openings, stepSec, length);
    const open = settles ? mouth.map((value, index) => Math.max(0, value * (1 + 0.7 * settleAt(index, delaySec)))) : mouth;
    const cutoff = open.map((value) => Math.min(12000, SHUT_HZ * OPEN_RATIO ** value));
    const throat = ladder(swirled, cutoff, { resonance: 0.4, drive: 1.3 });
    const voiced = scale(vowel(swirled, "o", "a", open.map((value) => Math.min(1, value)), 0.8), open.map((value) => value ** 1.3));
    const joined = sum(throat, scale(voiced, 1.1));
    const toned = eq(joined, [
      { kind: "lowCut", hz: 78, slope: 24 },
      { kind: "bell", hz: 190, db: -5, q: 0.7 },
      { kind: "highShelf", hz: 1500, db: 7 },
      { kind: "highCut", hz: 15000, slope: 12 },
    ]);
    const low = toStereo(lowpass(toMono(toned), 220, 24));
    const accent = open.map((value) => 0.42 + 0.58 * Math.min(1, value) ** 0.6);
    const envelope = adsr({ attack: 0.006, decay: heldSec, sustain: 1, release }, heldSec, length);
    const shaped = scale(scale(sum(low, highpass(toned, 220, 24)), accent), envelope);
    return leveled(settles ? scale(shaped, settledGain(length, { depthDb: 4, delaySec })) : shaped, heldSec, -10);
  });

export const subNote = (heldSec: number, settles = false): Float32Array => {
  const release = 0.035;
  const length = Math.round((heldSec + release) * SR);
  const tone = drive(sine(settles ? settling(length) : F1, length), { shape: "tanh", gainDb: 2 });
  return scale(tone, adsr({ attack: 0.006, decay: heldSec, sustain: 0.8, release, bend: 1.5 }, heldSec, length));
};

const tubaCycle = (): Wavetable =>
  once("tuba-cycle", () => {
    const wave = toMono(asset("horn/tuba-roar-f1.wav"));
    const at = (sec: number): Float64Array => {
      const first = Math.round((sec * SR) / CYCLE);
      return Float64Array.from({ length: SIZE }, (_, index) => {
        const position = (first + index / SIZE) * CYCLE;
        const whole = Math.floor(position);
        return lerp(wave[whole] ?? 0, wave[whole + 1] ?? 0, position - whole);
      });
    };
    return tableFrom(at(0.1), at(0.6), at(1.2));
  });

const blownDeep = (): Stereo => once("blown/deep", () => tune(asset("horn/deep.mp3"), 54.35, F1));
const blownShip = (): Stereo => once("blown/ship", () => tune(asset("horn/princess.mp3"), 105.6, F2));
const blownNear = (): Stereo => once("blown/near", () => tune(asset("horn/close.mp3"), 131.85, F2));

export const horn = (kind: Blast, heldSec: number, take: number): Stereo =>
  once(["horn", kind, heldSec.toFixed(4), take].join("/"), () => {
    const release = 0.06;
    const length = Math.round((heldSec + release) * SR);
    const source = random("horn/" + kind + "/" + String(take));
    const settles = kind === "bray";
    const broad = kind === "wide" || settles;
    const pitch = settles ? settling(length) : undefined;
    const deep = blownDeep();
    const ship = blownShip();
    const near = blownNear();
    const from = (audio: Stereo, sec: number): Stereo => {
      const piece = slice(audio, Math.round(sec * SR), Math.round(sec * SR) + length + (settles ? 4800 : 0));
      return settles ? wobbled(piece, length) : piece;
    };
    const real = sum(
      scale(normalize(from(deep, 1 + source.range(0, 1.2)), -1), 1),
      scale(normalize(from(ship, 1 + source.range(0, 2.5)), -1), broad ? 0.9 : 0.6),
      scale(normalize(highpass(from(near, 1 + source.range(0, 2.5)), 200, 12), -1), broad ? 0.7 : 0.4),
    );
    const made = stereo(length);
    [-5, 0, 6].forEach((cents, voice) => {
      const detune = 2 ** (cents / 1200);
      const tone = oscillate(tubaCycle(), pitch === undefined ? F1 * detune : pitch.map((value) => value * detune), length, { phase: source.next(), position: voice / 2 });
      const place = voice === 0 ? [1.2, 0.5] : voice === 1 ? [0.9, 0.9] : [0.5, 1.2];
      for (let index = 0; index < length; index += 1) {
        made.left[index]! += tone[index]! * place[0]! * 0.4;
        made.right[index]! += tone[index]! * place[1]! * 0.4;
      }
    });
    const mixed = sum(scale(normalize(real, -1), 1), scale(normalize(made, -1), 0.6));
    const opened = curve(
      kind === "short"
        ? [[0, 2600], [0.06, 1500], [heldSec + release, 500, 2]]
        : kind === "wide"
          ? [[0, 700], [0.05, 3600], [heldSec * 0.6, 2600], [heldSec + release, 700, 2]]
          : settles
            ? [[0, 900], [0.03, 4200], [heldSec * 0.5, 2000, -1], [heldSec + release, 500, 1]]
            : [[0, 500], [0.045, 2400], [heldSec * 0.7, 1200], [heldSec + release, 350, 2]],
      length,
    );
    const opening = settles ? swung(opened, 1.2) : opened;
    const rough = drive(mixed, { shape: "tube", gainDb: 11 });
    const rim = (channel: Float32Array): Float32Array => bite(channel, { fromHz: 480, gainDb: 12, opening: opening.map((value) => Math.min(12000, value * 3)) });
    const driven = sum(drive(lowpass(rough, opening, 24), { shape: "tanh", gainDb: 9 }), scale({ left: rim(rough.left), right: rim(rough.right) }, 0.45));
    const toned = eq(squash(driven, { amount: 0.45, crossovers: [200, 1800], downDb: -20 }), [
      { kind: "lowCut", hz: 74, slope: 24 },
      { kind: "bell", hz: 520, db: 2, q: 0.8 },
      { kind: "highShelf", hz: 2200, db: 4 },
    ]);
    const low = toStereo(lowpass(toMono(toned), 180, 24));
    const envelope = adsr({ attack: 0.005, decay: heldSec, sustain: 0.75, release, bend: 1.5 }, heldSec, length);
    return leveled(scale(normalize(sum(low, width(highpass(toned, 180, 24), 1.15)), 0), envelope), heldSec, -8.5);
  });

export const farHorn = (heldSec: number): Stereo =>
  once("far-horn/" + heldSec.toFixed(3), () => {
    const release = 0.5;
    const length = Math.round((heldSec + release) * SR);
    const ship = trimStart(blownShip(), -20, 5);
    const near = trimStart(blownNear(), -20, 5);
    const piece = (audio: Stereo): Stereo => normalize(slice(audio, 0, length), -1);
    const envelope = adsr({ attack: 0.25, decay: heldSec, sustain: 0.9, release, bend: 2 }, heldSec, length);
    return normalize(scale(lowpass(highpass(sum(piece(ship), scale(piece(near), db(-4))), 80, 24), 2200, 12), envelope), -1);
  });

const relative = (voice: AskVoice, heardHz: number): Float32Array => voice.semitones.map((value) => (440 * 2 ** ((voice.note.midi + value - 69) / 12)) / heardHz);

export const askHorn = (voice: AskVoice): Stereo => {
  const { heldSec, length } = voice;
  const ship = varispeed(slice(asset("horn/princess.mp3"), Math.round(1.4 * SR)), relative(voice, 105.6));
  const near = varispeed(slice(asset("horn/close.mp3"), Math.round(1.1 * SR)), relative(voice, 131.85));
  const envelope = adsr({ attack: 0.05, decay: heldSec, sustain: 0.85, release: length / SR - heldSec, bend: 2 }, heldSec, length);
  const mixed = sum(normalize(ship, -1), scale(normalize(near, -1), db(-5)));
  return normalize(scale(lowpass(highpass(mixed, 78, 24), 2600, 12), envelope), -1);
};

export const askPiano = (voice: AskVoice): Stereo => {
  const { heldSec, length } = voice;
  const struck = varispeed(trimStart(asset("nine/piano-high.wav"), -36, 0.3), relative(voice, 184.7));
  const bell = varispeed(trimStart(asset("nine/bell-soft.wav"), -34, 0.3), relative(voice, 678.6 / 2));
  const envelope = adsr({ attack: 0.001, decay: heldSec * 1.5, sustain: 0.5, release: length / SR - heldSec, bend: 2 }, heldSec, length);
  return normalize(scale(sum(normalize(struck, -1), scale(normalize(bell, -1), db(-15))), envelope), -1);
};
