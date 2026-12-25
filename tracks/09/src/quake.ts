import { clamp, fade, hz, lowpass, highpass, normalize, reverse, sample, settle, SR, svf, toMono, toStereo, varispeed, type Stereo } from "../../../common/src/index.ts";
import { ASSETS } from "./bank.ts";
import { remember } from "./players.ts";

export const STATIONS = [
  { name: "abpo", arrivalMin: 10.5 },
  { name: "voi", arrivalMin: 12 },
  { name: "msey", arrivalMin: 13 },
  { name: "kmbo", arrivalMin: 14.5 },
  { name: "lsz", arrivalMin: 17 },
  { name: "mbar", arrivalMin: 18 },
  { name: "furi", arrivalMin: 21 },
  { name: "snzo", arrivalMin: 64 },
] as const;

export const SPEED_UP = 911.4;
export const QUAKE_MIDI = 34;

export const record = remember((name) => toMono(sample(ASSETS + "waves/" + name + ".wav")));

const bothWays = (audio: Float32Array, change: (channel: Float32Array) => Float32Array): Float32Array => reverse(change(reverse(change(audio))));

export const narrow = remember((name) => bothWays(record(name), (audio) => svf(audio, "band", hz(QUAKE_MIDI), 5)));

const envelopeOf = (audio: Float32Array, cutoff: number): Float32Array => {
  const squared = new Float32Array(audio.length);
  for (let index = 0; index < audio.length; index += 1) squared[index] = audio[index]! ** 2;
  const smooth = bothWays(squared, (channel) => lowpass(channel, cutoff, 12));
  for (let index = 0; index < smooth.length; index += 1) smooth[index] = Math.sqrt(Math.max(0, smooth[index]!) * 2);
  return smooth;
};

export const steady = remember((name) => {
  const tone = narrow(name);
  const level = envelopeOf(tone, 12);
  const peak = level.reduce((best, value) => Math.max(best, value), 0);
  let from = 0;
  let to = level.length - 1;
  while (level[from]! < peak * 0.07) from += 1;
  while (level[to]! < peak * 0.07) to -= 1;
  const out = new Float32Array(to - from);
  for (let index = 0; index < out.length; index += 1) out[index] = tone[from + index]! / Math.max(level[from + index]!, peak * 0.05);
  return out;
});

const upward = (audio: Float32Array, from: number): number => {
  let index = from;
  while (index < audio.length - 1 && !(audio[index]! <= 0 && audio[index + 1]! > 0)) index += 1;
  return index;
};

const ORDER = ["kmbo", "voi", "abpo", "msey", "lsz"] as const;

export const quakeNote = (
  midi: number,
  heldSec: number,
  options: { attackSec?: number; releaseSec?: number; fromMidi?: number; glideSec?: number; station?: string; settleDepth?: number } = {},
): Stereo => {
  const release = options.releaseSec ?? 0.03;
  const length = Math.round((heldSec + release) * SR);
  const rate = 2 ** ((midi - QUAKE_MIDI) / 12);
  const needed = length * Math.max(rate, options.fromMidi === undefined ? 0 : 2 ** ((options.fromMidi - QUAKE_MIDI) / 12)) + 64;
  const name = options.station ?? ORDER.find((station) => steady(station).length > needed) ?? "kmbo";
  const whole = steady(name);
  const start = upward(whole, clamp(Math.round(whole.length * 0.12), 0, Math.max(0, whole.length - Math.ceil(needed))));
  const source = whole.subarray(start);
  const speeds = new Float32Array(length);
  const glide = Math.max(1, Math.round((options.glideSec ?? 0.06) * SR));
  const sway = options.settleDepth === undefined ? undefined : settle(length, { depth: options.settleDepth, delaySec: 0.05 });
  for (let index = 0; index < length; index += 1) {
    const origin = options.fromMidi ?? midi;
    const passed = Math.min(1, index / glide);
    const eased = passed * passed * (3 - 2 * passed);
    speeds[index] = 2 ** ((origin + (midi - origin) * eased - QUAKE_MIDI + (sway?.[index] ?? 0)) / 12);
  }
  return toStereo(fade(varispeed(Float32Array.from(source), speeds), options.attackSec ?? 0.004, release));
};

const thud = remember((name) => toStereo(normalize(fade(lowpass(highpass(record(name), 30, 12), 220, 12), 0.01, 0.6), -1)));
const moved = remember((id) => {
  const [name, shift] = id.split("@");
  return varispeed(thud(name!), 2 ** (Number(shift) / 12));
});
export const boom = (name: string, shift = 0): Stereo => (shift === 0 ? thud(name) : moved(name + "@" + String(shift)));

export const texture = remember((name) => toStereo(normalize(fade(highpass(record(name), 140, 24), 0.02, 0.4), -1)));
