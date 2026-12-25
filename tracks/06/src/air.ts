import {
  clamp,
  curve,
  db,
  drive,
  eq,
  fade,
  follow,
  highpass,
  lengthOf,
  lowpass,
  mapStereo,
  mixInto,
  normalize,
  onePole,
  pan,
  reverb,
  reverse,
  scale,
  slice,
  SR,
  stereo,
  svf,
  trimStart,
  width,
  type Grid,
  type Signal,
  type Stereo,
} from "../../../common/src/index.ts";
import { asset, boom, cut, F1, F3, F4, F5, once, tune } from "./kit.ts";
import { DAY, listen, SLIDE, speedFor } from "./material/record.ts";
import { GRID, place } from "./plan.ts";

export const SECOND_SLIDE = Date.UTC(2023, 9, 11, 16, 35) / 1000;

const STEPS_PER_DAY = { low: 240, high: 60 } as const;

const even = (audio: Float32Array, reachSec: number, strength: number): Float32Array => {
  const level = follow(audio.map(Math.abs), 40, reachSec * 1000);
  const reference = level.reduce((total, value) => total + value, 0) / level.length;
  return audio.map((value, index) => value * clamp((reference / (level[index]! + reference * 0.004)) ** strength, 0.05, 40));
};

export type Heard = { tone: Stereo; octave: Stereo; quakes: Stereo; hiss: Stereo };

export const hear = (event: "september" | "october", pace: keyof typeof STEPS_PER_DAY, bars: number): Heard =>
  once(["heard", event, pace, bars].join("/"), () => {
    const speed = speedFor(GRID.stepSec, STEPS_PER_DAY[pace]);
    const length = Math.round(bars * GRID.barSec * SR);
    const from = event === "september" ? SLIDE + 330 : SECOND_SLIDE;
    const heard = (station: string): Float32Array => listen(event + "." + station, from, speed, length);
    const both: Stereo = { left: heard("ALE"), right: heard("BFO") };
    const base = pace === "low" ? F1 : F3;
    const ring = (center: number, q: number, strength: number): Stereo =>
      mapStereo(both, (channel) => normalize(even(svf(svf(channel, "band", center, q), "band", center, q), 0.8, strength), -1));
    return {
      tone: ring(base, 9, 0.62),
      octave: ring(base * 2, 14, 0.5),
      quakes: mapStereo(both, (channel) => normalize(even(svf(highpass(channel, base * 1.6, 24), "low", base * 7), 2, 0.3), -1)),
      hiss: mapStereo(both, (channel) => normalize(even(highpass(channel, base * 8, 24), 1.5, 0.7), -1)),
    };
  });

const NEEDLE_SPEED = 368;

export const written = (event: "september" | "october", hours: number, length: number): Float32Array =>
  listen(event + ".ALE", (event === "september" ? SLIDE : SECOND_SLIDE) + hours * 3600, NEEDLE_SPEED, length, { seicheOnly: true });

export const nineDays = (length: number): Float32Array => {
  const whole = listen("september.ALE", SLIDE + 1200, (9 * DAY) / (length / SR), length, { seicheOnly: true });
  const kept = follow(whole.map(Math.abs), 60, 500);
  const top = kept.reduce((most, value) => Math.max(most, value), 1e-9);
  const lead = SR;
  const swing = written("september", 1.5, length + lead);
  const level = follow(swing.map(Math.abs), 40, 400);
  const usual = level.reduce((total, value) => total + value, 0) / level.length;
  return swing.map((value, index) => (value / (level[index]! + usual * 0.2)) * (0.05 + (kept[Math.max(Math.round(0.3 * SR), index - lead)]! / top) ** 0.35)).slice(lead);
};

export const sloshPan = (grid: Grid, depth: number): Float32Array => {
  const out = new Float32Array(grid.length);
  for (let index = 0; index < out.length; index += 1) {
    out[index] = depth * place(grid.stepOf(index / SR) / 16);
  }
  return out;
};

export const tilt = (audio: Stereo, amountDb: Signal, pivotHz = 900): Stereo =>
  mapStereo(audio, (channel) => {
    const low = onePole(channel, pivotHz);
    const out = new Float32Array(channel.length);
    for (let index = 0; index < out.length; index += 1) {
      const amount = typeof amountDb === "number" ? amountDb : amountDb[index]!;
      const bright = 10 ** (amount / 40);
      out[index] = low[index]! / bright + (channel[index]! - low[index]!) * bright;
    }
    return out;
  });

export const slosh = (audio: Stereo, grid: Grid, options: { pan: number; tiltDb: number }): Stereo =>
  tilt(pan(audio, sloshPan(grid, options.pan)), sloshPan(grid, options.tiltDb));

export const landslide = (): Stereo =>
  once("landslide", () => {
    const length = Math.round(11 * SR);
    const out = stereo(length);
    const place = (audio: Stereo, sec: number, gainDb: number, side = 0): void =>
      mixInto(out, audio, Math.round(sec * SR), { gain: db(gainDb), pan: side });
    const crack = normalize(highpass(cut("ice/svalbard.mp3", 13.262, 5, 3), 110, 24), -1);
    const burst = normalize(cut("ice/calving.mp3", 13.462, 6, 4), -1);
    const rock = normalize(eq(cut("rock/slide.mp3", 5.1, 10.5, 8), [{ kind: "lowCut", hz: 60, slope: 24 }, { kind: "highShelf", hz: 2500, db: 6 }]), -1);
    const water = normalize(highpass(cut("water/drum-3.wav", 0.4, 9, 7), 300, 12), -1);
    const slab = normalize(cut("ice/slow-crack.mp3", 9.307, 1.2, 0.8), -1);
    place(burst, 0, 0);
    place(crack, 0.02, -4, -0.3);
    place(slab, 0, -9, 0.4);
    place(scale(rock, curve([[0, 0.2], [0.8, 1, -2], [4, 0.8], [10.4, 0, 2]], lengthOf(rock))), 0, -4, 0.25);
    place(scale(water, curve([[0, 0], [1.8, 1, -1], [4.5, 0.6], [9, 0, 2]], lengthOf(water))), 0.4, -11, -0.2);
    place(boom(), 0, -1);
    const dirty = drive(normalize(out, -2), { shape: "tanh", gainDb: 7, mix: 0.7 });
    return normalize(fade(width(dirty, 1.2), 0, 3), -0.5);
  });

export const riser = (heldSec: number, seedSec: number): Stereo => {
  const length = Math.round(heldSec * SR);
  const wave = normalize(slice(asset("water/drum-1.wav"), Math.round(seedSec * SR), Math.round(seedSec * SR) + length), -1);
  const opened = lowpass(highpass(wave, 260, 12), curve([[0, 500], [heldSec, 11000, -2]], length), 24);
  const turning = Float32Array.from({ length }, (_, index) => 0.7 * Math.sin(2 * Math.PI * (index / length) * 2));
  return scale(normalize(pan(opened, turning), -1), curve([[0, 0], [heldSec, 1, -2.4]], length));
};

export const pulledBack = (source: Stereo, heldSec: number): Stereo => {
  const length = Math.round(heldSec * SR);
  const wet = reverb(slice(source, 0, Math.min(lengthOf(source), length)), { decaySec: heldSec * 1.3, size: 1.2, preDelayMs: 0, dampHz: 6000, lowCutHz: 200, tailSec: heldSec });
  return normalize(fade(slice(reverse(slice(wet, 0, length)), 0, length), 0.05, 0.004), -1);
};

export const ironBow = (heldSec: number): Stereo => {
  const bowed = tune(trimStart(asset("air/bowed-iron.wav"), -20, 5), 1048.8, F5);
  const length = Math.min(lengthOf(bowed), Math.round(heldSec * SR));
  return normalize(fade(slice(bowed, 0, length), 0.4, heldSec * 0.4), -1);
};

export const glassBow = (fromSec: number, heldSec: number): Stereo => {
  const bowed = tune(slice(asset("air/glass.wav"), Math.round(fromSec * SR)), 732.4, F4);
  return normalize(fade(slice(bowed, 0, Math.round(heldSec * SR)), heldSec * 0.35, heldSec * 0.45), -1);
};

export const wave = (which: 1 | 2 | 3, fromSec: number, heldSec: number, side: number): Stereo => {
  const length = Math.round(heldSec * SR);
  const water = normalize(slice(asset("water/drum-" + String(which) + ".wav"), Math.round(fromSec * SR), Math.round(fromSec * SR) + length), -1);
  const swept = lowpass(highpass(water, 220, 12), curve([[0, 900], [heldSec * 0.5, 7000], [heldSec, 700]], length), 12);
  const path = Float32Array.from({ length }, (_, index) => side * Math.cos((Math.PI * index) / length));
  return scale(pan(swept, path), Float32Array.from({ length }, (_, index) => Math.sin((Math.PI * index) / length) ** 1.5));
};
