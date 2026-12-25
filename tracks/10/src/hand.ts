import {
  curve,
  db,
  fade,
  highpass,
  hz,
  knocks,
  layer,
  loopTo,
  lowpass,
  needle,
  normalize,
  pitched,
  scale,
  seated,
  seconds,
  settled,
  slice,
  toMono,
  varispeed,
  type Stereo,
} from "../../../common/src/index.ts";
import { raw, struck } from "./assets.ts";
import { throughShelf } from "./bass.ts";

const RECORD_RATE = 200;
const LEAD_SEC = 60;

export const shelfKnock = (): Stereo => {
  const wood = knocks({ hz: hz(49), from: 0.75 })[3]!;
  const ring = highpass(pitched(struck("tink"), 1.13), 900, 12);
  return seated(layer({ audio: normalize(wood), gainDb: -3 }, { audio: normalize(ring), gainDb: -1 }), { roomDb: -9 });
};

export const written = (which: "first" | "second", minute: number, minutes: number, sec: number, seed: string): Stereo => {
  const record = toMono(raw(which === "first" ? "record-slip1" : "record-slip2"));
  const from = Math.max(0, Math.round((LEAD_SEC + minute * 60) * RECORD_RATE));
  const motion = record.slice(from, Math.min(record.length, from + Math.max(8, Math.round(minutes * 60 * RECORD_RATE))));
  return seated(fade(needle(motion, seconds(sec), { seed }), 0.002, 0.012));
};

export const pressed = (audio: Stereo, levelDb: number): Stereo => {
  const scratch = toMono(highpass(audio, 1200, 24));
  const power = scratch.reduce((total, value) => total + value * value, 0) / scratch.length;
  return scale(audio, db(levelDb) / Math.sqrt(power));
};

export const straight = (sec: number): Stereo =>
  seated(fade(needle(Float32Array.from({ length: 64 }, (_, index) => index), seconds(sec), { seed: "straight" }), 0.01, 0.02));

export const bowed = (midi: number, sec: number, depth: number): Stereo => {
  const length = seconds(sec);
  const frequency = settled(hz(midi), length, { depth, delaySec: 0.05 });
  const source = normalize(slice(raw("brakeBowA"), seconds(1.4), seconds(5.4)));
  const rate = frequency.map((value) => value / 1047.4);
  const tone = varispeed(loopTo(source, Math.ceil((length * hz(midi + Math.abs(depth) + 1)) / 1047.4) + 4800, 0.4), rate);
  const swell = curve([[0, 0], [Math.min(0.9, sec * 0.2), 1, -1], [Math.max(1, sec - 0.7), 0.9], [sec, 0]], length);
  return normalize(scale(lowpass(throughShelf(tone, 0.2), 4200, 12), swell), -1);
};
