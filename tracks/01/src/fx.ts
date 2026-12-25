import {
  at,
  clamp,
  clip,
  db,
  drive,
  eq,
  fade,
  highpass,
  lowpass,
  mixInto,
  readAudio,
  scale,
  slice,
  SR,
  stereo,
  varispeed,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { earthClip, QUAKE_GAP_SEC, QUAKE_LEAD_SEC } from "./earth.ts";
import { rawPath } from "./fetch.ts";
import { banked, onsetOf } from "./kit.ts";
import { octaveRiser } from "./low.ts";
import { HANDS } from "./sources.ts";
import { barSample, HIGH_REED, LOW_REED, STEP } from "./theory.ts";

const CYMBAL = "Idiophones/Struck Idiophones/Suspended Cymbal 1/";
const DRUM = "Membranophones/Struck Membranophones/Bass Drum 2/";
const OCEAN = "Membranophones/Other Membranophones/Ocean Drum/";

const peaked = (audio: Stereo): Stereo => {
  let peak = 1e-6;
  for (const side of [audio.left, audio.right]) for (const value of side) peak = Math.max(peak, Math.abs(value));
  return scale(audio, 1 / peak);
};

const orchestral = (path: string): Stereo => banked("fx/" + path.split("/").at(-1)!, () => peaked(readAudio(rawPath({ source: "vcsl", path: path + ".wav" }))));

const endingAt = (target: Stereo, audio: Stereo, peakSec: number, bar: number, gainDb: number, bars: number): void => {
  const end = barSample(bar);
  const length = Math.min(barSample(bars), Math.round(peakSec * SR));
  const from = Math.round(peakSec * SR) - length;
  const cut = fade(slice(audio, from, from + length), 0.4, 0.004);
  mixInto(target, cut, end - length, { gain: db(gainDb) });
};

export const multiphonicRise = (bar: number, gainDb: number, options: { ratio?: number; lowHz?: number } = {}): ((target: Stereo) => void) => {
  const ratio = (options.ratio ?? 1) * (LOW_REED / 146.9);
  const audio = banked("fx/multiphonic_" + ratio.toFixed(4), () => {
    const raw = readAudio(rawPath(HANDS.multiphonic));
    const cut = slice(raw, Math.round(8.95 * SR), Math.round(17.68 * SR));
    return peaked(varispeed(cut, ratio));
  });
  return (target) => {
    const shaped = highpass(audio, options.lowHz ?? 110, 24);
    mixInto(target, fade(shaped, 0.5, 0.004), barSample(bar) - audio.left.length, { gain: db(gainDb) });
  };
};

export const liftRiser = (grid: Grid): Stereo =>
  octaveRiser(
    grid,
    [
      { bar: 56, bars: 2, octave: -2 },
      { bar: 58, bars: 2, octave: -1 },
      { bar: 60, bars: 2, octave: 0 },
      { bar: 62, bars: 1, octave: 1 },
    ],
    { drive: 9, from: -20, to: -3 },
  );

export const pullRiser = (grid: Grid): Stereo =>
  octaveRiser(
    grid,
    [
      { bar: 152, bars: 4, octave: -1 },
      { bar: 156, bars: 2, octave: 0 },
      { bar: 158, bars: 1, octave: 1 },
    ],
    { drive: 7, from: -26, to: -8 },
  );

export const swells = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  multiphonicRise(63, -3)(out);
  multiphonicRise(159, -5, { ratio: HIGH_REED / LOW_REED })(out);
  multiphonicRise(216, -6)(out);
  const cymbal = highpass(orchestral(CYMBAL + "susCymb1_cresc_7.5s"), 500, 12);
  endingAt(out, cymbal, 7.18, 63, -9, 5);
  endingAt(out, cymbal, 7.18, 159, -8, 5);
  endingAt(out, cymbal, 7.18, 216, -10, 4);
  const roll = lowpass(orchestral(DRUM + "bassdrum_cresc_med"), 300, 12);
  endingAt(out, roll, 13.38, 159, -5, 7);
  return out;
};

export const impacts = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const skin = orchestral(DRUM + "bassdrum_hit_ff");
  const start = onsetOf(skin, 0.1);
  const tuned = varispeed(slice(skin, Math.max(0, start - 48), start + Math.round(5 * SR)), LOW_REED / 4 / 42.5);
  const boom = fade(lowpass(tuned, 400, 12), 0.0005, 1.5);
  for (const [bar, gain] of [
    [40, 0.3],
    [64, 0.7],
    [96, 0.5],
    [128, 0.62],
    [160, 0.75],
    [192, 0.6],
    [216, 0.6],
    [224, 0.5],
  ] as const) {
    mixInto(out, boom, barSample(bar) - 48, { gain });
  }
  return out;
};

export const washes = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const ocean = eq(highpass(orchestral(OCEAN + "OceanDrum_Sus_2_Mid"), 250, 12), [{ kind: "highShelf", hz: 6000, db: -3 }]);
  const lay = (from: number, to: number, gainDb: number, edge: number): void => {
    const start = barSample(from);
    const length = Math.min(barSample(to) - start, ocean.left.length);
    const shape = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      shape[index] = Math.min(clamp(index / SR / edge, 0, 1), clamp((length - index) / SR / edge, 0, 1)) ** 1.5;
    }
    mixInto(out, scale(slice(ocean, 0, length), shape), start, { gain: db(gainDb) });
  };
  lay(96, 111, -24, 4);
  lay(134, 149, -19, 5);
  lay(192, 206, -24, 4);
  return out;
};

const QUAKE_BARS = 3;
const QUAKE_SHARE = (QUAKE_GAP_SEC - barSample(QUAKE_BARS) / SR) / 2;

export const QUAKE_STEPS = [-QUAKE_SHARE, QUAKE_GAP_SEC - QUAKE_SHARE].map((sec) => at(160) + sec / STEP);

export const quakeRoar = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const quake = peaked(earthClip("quake"));
  const thick = clip(drive(highpass(quake, 85, 24), { shape: "tube", gainDb: 17, trimDb: 0 }), { ceilingDb: -5, softness: 0.5 });
  const shaped = eq(thick, [
    { kind: "bell", hz: 480, db: 3, q: 0.7 },
    { kind: "bell", hz: 1500, db: 4, q: 0.7 },
    { kind: "highCut", hz: 5200, slope: 12 },
  ]);
  mixInto(out, fade(shaped, 0.0005, 2.4), barSample(160) - Math.round((QUAKE_LEAD_SEC + QUAKE_SHARE) * SR), { gain: 1 });
  return out;
};
