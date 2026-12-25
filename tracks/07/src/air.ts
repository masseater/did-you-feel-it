import {
  adsr,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  impulse,
  convolveStereo,
  layer,
  lowpass,
  noise,
  normalize,
  pitched,
  play,
  random,
  reverse,
  scale,
  seconds,
  sine,
  slice,
  stereo,
  sum,
  svf,
  toMono,
  toStereo,
  trimStart,
  varispeed,
  voiceLine,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { crash, once, raw, thud } from "./kit.ts";
import { record } from "./waves.ts";

export const impact = (size: "big" | "small" | "shadow"): Stereo =>
  once("impact/" + size, () => {
    const length = seconds(size === "small" ? 2.4 : 6);
    const gong = pitched(trimStart(raw("gong-fff")), size === "shadow" ? -12 : -5);
    const body = fade(slice(gong, 0, Math.min(length, gong.left.length)), 0.001, size === "small" ? 1.4 : 4);
    const drop = sine(curve([[0, 92], [0.09, 46, 3], [0.5, 33.5], [2.4, 32.7]], length), length);
    const boom = scale(toStereo(drop), curve([[0, 0], [0.004, 1], [0.35, 0.75], [size === "small" ? 0.9 : 2.2, 0]], length));
    const mixed = layer(
      { audio: eq(body, [{ kind: "lowCut", hz: 90, slope: 24 }, { kind: "highCut", hz: size === "shadow" ? 1400 : 5200, slope: 12 }]), gainDb: size === "small" ? -10 : -6 },
      { audio: thud(), gainDb: -3 },
      { audio: boom, gainDb: size === "small" ? -9 : -4 },
    );
    return normalize(drive(mixed, { shape: "soft", gainDb: 3 }), 0);
  });

export const backwards = (lengthSec: number, source: "gong" | "crash" | "scrape"): Stereo =>
  once(["backwards", lengthSec.toFixed(2), source].join("/"), () => {
    const audio = source === "gong" ? pitched(trimStart(raw("gong-fff")), -3) : source === "crash" ? crash(1) : pitched(raw("gong-scrape"), -5);
    const cut = sum(slice(audio, 0, seconds(lengthSec)), stereo(seconds(lengthSec)));
    return normalize(fade(reverse(highpass(fade(cut, 0, lengthSec * 0.5), 220, 24)), lengthSec * 0.35, 0.003), 0);
  });

export const climb = (lengthSec: number, degree: number, options: { from: number; to: number }): Stereo =>
  once(["climb", lengthSec.toFixed(2), degree, options.from, options.to].join("/"), () => {
    const length = seconds(lengthSec);
    const { audio, first } = record(degree);
    const source = audio.slice(first);
    const rate = curve([[0, options.from], [lengthSec, options.to, -2.5]], length);
    const wave = varispeed(source, rate);
    const hiss = noise(length, random("climb"), "pink");
    const cutoff = curve([[0, 260], [lengthSec, 5200, -3]], length);
    const air = svf(hiss, "band", cutoff, 1.6);
    const swell = curve([[0, 0], [lengthSec * 0.5, 0.12], [lengthSec, 1, -2]], length);
    const both = new Float32Array(length);
    const waveGain = 0.7 / Math.max(1e-6, peak(wave));
    const airGain = 0.5 / Math.max(1e-6, peak(air));
    for (let index = 0; index < length; index += 1) both[index] = wave[index]! * waveGain + air[index]! * airGain;
    const shaped = scale(toStereo(highpass(drive(both, { shape: "tanh", gainDb: 5 }), 180, 24)), swell);
    const spread = convolveStereo(shaped, impulse("climb", { decaySec: 1.1, dampHz: 6000, early: 6 }));
    return normalize(fade(sum(shaped, scale(spread, db(-7))), 0, 0.006), 0);
  });

const peak = (audio: Float32Array): number => {
  let high = 0;
  for (let index = 0; index < audio.length; index += 1) high = Math.max(high, Math.abs(audio[index]!));
  return high;
};

export const drone = (grid: Grid, notes: readonly Note[]): Stereo =>
  play(grid, notes, 1.2, ({ frequency, heldSec, length }) => {
    const low = sine(frequency, length);
    const second = sine(frequency * 2, length, { phase: 0.21 });
    const third = sine(frequency * 3.004, length, { phase: 0.4 });
    const breathe = sine(1 / 5.517, length);
    const out = stereo(length);
    for (let index = 0; index < length; index += 1) {
      const wide = third[index]! * 0.05 * (1 + 0.5 * breathe[index]!);
      const middle = low[index]! * 0.8 + second[index]! * (0.2 + 0.07 * breathe[index]!);
      out.left[index] = middle + wide;
      out.right[index] = middle - wide * 0.6;
    }
    return scale(drive(out, { shape: "soft", gainDb: 3 }), adsr({ attack: 2.5, decay: 1, sustain: 0.9, release: 1.1 }, heldSec, length));
  });

export const lowSwell = (grid: Grid, notes: readonly Note[]): Stereo =>
  play(grid, notes, 0.02, ({ note, frequency, heldSec, length }) => {
    const falling = note.tag === "fall";
    const rising = note.tag === "rise";
    const pitch = curve(
      falling ? [[0, frequency * 2.2], [0.08, frequency, 3], [heldSec, frequency * 0.97]] : [[0, frequency], [heldSec, frequency * (rising ? 1.06 : 1)]],
      length,
    );
    const tone = drive(sine(pitch, length), { shape: "tanh", gainDb: 4 });
    const level = curve(
      falling
        ? [[0, 0], [0.004, 1], [0.5, 0.6], [heldSec, 0]]
        : [[0, 0], [heldSec * 0.55, 0.6], [heldSec * 0.97, rising ? 1 : 0.72], [heldSec, 0]],
      length,
    );
    return scale(tone, level);
  });

export const heartbeat = (): Stereo =>
  once("heartbeat", () => {
    const length = seconds(0.55);
    const tone = sine(curve([[0, 74], [0.05, 41, 3], [0.5, 32.7]], length), length);
    const soft = scale(tone, curve([[0, 0], [0.006, 1], [0.12, 0.7], [0.5, 0]], length));
    const paper = lowpass(toMono(thud()).slice(0, length), 420, 24);
    const both = new Float32Array(length);
    for (let index = 0; index < length; index += 1) both[index] = soft[index]! + 0.7 * (paper[index] ?? 0);
    return toStereo(normalize(both, 0));
  });

export const QUESTION = "did-you-hear-creaking-or-other-noises";

export const speak = (style: "phone" | "close", fromSec = 0, toSec = 10): Stereo =>
  once(["speak", style, fromSec, toSec].join("/"), () => {
    const line = voiceLine((style === "close" ? "dry/" : "") + QUESTION);
    const cut = fade(slice(line, seconds(fromSec), Math.min(line.left.length, seconds(toSec))), fromSec > 0 ? 0.012 : 0.001, 0.04);
    const shaped = eq(drive(cut, { shape: "soft", gainDb: style === "close" ? 3 : 6 }), [
      { kind: "lowCut", hz: style === "close" ? 130 : 320, slope: 24 },
      { kind: "bell", hz: 2800, db: 2.5, q: 0.8 },
    ]);
    return normalize(shaped, 0);
  });

export const creakLong = (kind: "door" | "tick" | "front" | "cathedral" | "twist"): Stereo =>
  once("creak-long/" + kind, () => {
    const name = { door: "creak-door", tick: "creak-tick", front: "creak-front", cathedral: "creak-cathedral", twist: "creak-twist" }[kind];
    const source = trimStart(raw(name), -30);
    const slowed = pitched(source, kind === "tick" ? 0 : -5);
    const cut = slice(slowed, 0, seconds(4.5));
    return normalize(eq(fade(cut, 0.004, 0.6), [{ kind: "lowCut", hz: 140, slope: 24 }, { kind: "highCut", hz: 7000, slope: 12 }]), 0);
  });
