import {
  clip,
  compress,
  cored,
  crush,
  curve,
  drive,
  eq,
  fade,
  highpass,
  hz,
  layer,
  lowpass,
  normalize,
  pitched,
  scale,
  slice,
  SR,
  toMono,
  toStereo,
  transient,
  type Stereo,
} from "../../../common/src/index.ts";
import { struck } from "./assets.ts";

export const cut = (audio: Stereo, sec: number, fadeSec = 0.04): Stereo =>
  fade(slice(audio, 0, Math.round(sec * SR)), 0, fadeSec);

export const sampler = (audio: Stereo, rateHz = 26000, bits = 12): Stereo => lowpass(crush(audio, { bits, rateHz }), 15000, 12);

const centered = (audio: Stereo): Stereo => toStereo(toMono(audio));

export const front = (audio: Stereo, bodyDb: number, holdSec = 0.004, settleSec = 0.012): Stereo =>
  scale(audio, curve([[0, 1], [holdSec, 1], [settleSec, 10 ** (bodyDb / 20)]], audio.left.length));

export const kick = (): Stereo => {
  const punch = eq(cut(centered(struck("kickDirty")), 0.16, 0.09), [
    { kind: "lowCut", hz: 52, slope: 24 },
    { kind: "bell", hz: 105, db: 2, q: 1 },
    { kind: "bell", hz: 420, db: -4, q: 0.9 },
  ]);
  const thud = pitched(centered(struck("kickTek")), -2.4);
  const body = eq(cut(scale(thud, curve([[0, 1], [0.05, 1], [0.21, 0.08, 2]], thud.left.length)), 0.21, 0.05), [
    { kind: "lowCut", hz: 38, slope: 24 },
  ]);
  const beater = eq(cut(centered(struck("kickBeater")), 0.07, 0.045), [
    { kind: "lowCut", hz: 700, slope: 24 },
    { kind: "highShelf", hz: 2400, db: 7 },
  ]);
  const room = eq(cut(struck("kickRoom"), 0.09, 0.06), [
    { kind: "lowCut", hz: 900, slope: 12 },
    { kind: "bell", hz: 3600, db: 4, q: 0.9 },
  ]);
  const iron = eq(cut(centered(pitched(struck("shelf2"), -4)), 0.06, 0.045), [{ kind: "lowCut", hz: 500, slope: 24 }]);
  const joined = layer(
    { audio: normalize(punch), gainDb: 0 },
    { audio: normalize(body), gainDb: 0.5 },
    { audio: normalize(beater), gainDb: 1 },
    { audio: normalize(room), gainDb: -5 },
    { audio: normalize(iron), gainDb: -11 },
  );
  const hard = drive(transient(normalize(joined), { attackDb: 3 }), { shape: "tanh", gainDb: 6 });
  return normalize(front(sampler(clip(normalize(hard, 3), { ceilingDb: 0, softness: 0.2 }), 32000), -3.2), -1);
};

export const snare = (): Stereo => {
  const body = eq(cut(pitched(struck("snareBody"), -1.4), 0.2, 0.12), [
    { kind: "lowCut", hz: 150, slope: 24 },
    { kind: "bell", hz: 205, db: 3, q: 1.4 },
    { kind: "bell", hz: 520, db: -4, q: 1 },
  ]);
  const hard = eq(cut(struck("snareHard"), 0.22, 0.12), [{ kind: "lowCut", hz: 155, slope: 24 }]);
  const crack = eq(cut(struck("snareCrack"), 0.13, 0.09), [
    { kind: "lowCut", hz: 380, slope: 12 },
    { kind: "bell", hz: 1900, db: 3, q: 0.8 },
  ]);
  const rim = eq(cut(struck("snareRim"), 0.1, 0.07), [{ kind: "lowCut", hz: 900, slope: 24 }]);
  const wire = eq(cut(struck("snareWire"), 0.24, 0.17), [
    { kind: "lowCut", hz: 1800, slope: 24 },
    { kind: "highShelf", hz: 6500, db: 3 },
  ]);
  const hiss = eq(cut(struck("snareZome"), 0.26, 0.18), [{ kind: "lowCut", hz: 4200, slope: 24 }]);
  const iron = eq(cut(pitched(struck("shelf1"), 7), 0.2, 0.15), [{ kind: "lowCut", hz: 1100, slope: 24 }]);
  const joined = layer(
    { audio: normalize(body), gainDb: -1 },
    { audio: normalize(hard), gainDb: -2 },
    { audio: normalize(crack), gainDb: -1.5 },
    { audio: normalize(rim), gainDb: -7 },
    { audio: normalize(wire), gainDb: -7 },
    { audio: normalize(hiss), gainDb: -14 },
    { audio: normalize(iron), gainDb: -13 },
  );
  const pressed = compress(normalize(joined), { thresholdDb: -18, ratio: 3.5, attackMs: 4, releaseMs: 90, makeupDb: 6, mix: 0.55 });
  const hot = eq(drive(normalize(pressed), { shape: "tanh", gainDb: 5.5 }), [{ kind: "highShelf", hz: 5200, db: -4 }]);
  return normalize(cored(sampler(clip(normalize(hot, 1.5), { ceilingDb: 0, softness: 0.2 }), 34000), { hz: hz(56), mixDb: -8 }), -1);
};

export const machineSnare = (): Stereo =>
  normalize(crush(clip(drive(cut(pitched(snare(), 1.5), 0.13, 0.05), { shape: "tanh", gainDb: 6 }), { ceilingDb: -2 }), { bits: 7, rateHz: 15000, mix: 0.7 }), -1);

export const ghost = (): readonly Stereo[] =>
  ["ghostA", "ghostB"].map((name) =>
    normalize(
      sampler(
        eq(cut(pitched(struck(name), 1), 0.09, 0.06), [
          { kind: "lowCut", hz: 190, slope: 24 },
          { kind: "bell", hz: 2600, db: 4, q: 0.8 },
        ]),
      ),
      -1,
    ),
  );

const metalTick = (name: string, semitones: number, sec: number, lowHz: number): Stereo =>
  normalize(eq(cut(pitched(struck(name), semitones), sec, sec * 0.7), [{ kind: "lowCut", hz: lowHz, slope: 24 }]), -1);

export const hat = (): Stereo =>
  normalize(
    sampler(
      layer(
        { audio: normalize(highpass(cut(struck("hatTight"), 0.05, 0.036), 5200, 24)), gainDb: -1 },
        { audio: metalTick("tick1", 0, 0.03, 4500), gainDb: -2 },
        { audio: metalTick("tick3", -2, 0.045, 3200), gainDb: -7 },
      ),
      36000,
    ),
    -1,
  );

export const openHat = (): Stereo =>
  normalize(
    sampler(
      layer(
        { audio: normalize(highpass(cut(struck("hatOpen"), 0.2, 0.12), 4200, 24)), gainDb: 0 },
        { audio: metalTick("tick4", -3, 0.13, 3500), gainDb: -9 },
      ),
      36000,
    ),
    -1,
  );

export const ride = (): Stereo =>
  normalize(
    eq(cut(struck("rideBow"), 0.5, 0.36), [
      { kind: "lowCut", hz: 2600, slope: 24 },
      { kind: "bell", hz: 5200, db: 2, q: 1 },
      { kind: "bell", hz: 8783, db: -5, q: 24 },
      { kind: "bell", hz: 9709, db: -5, q: 24 },
      { kind: "bell", hz: 10113, db: -8, q: 24 },
    ]),
    -1,
  );

export const crash = (): Stereo =>
  normalize(eq(cut(struck("crash"), 3.4, 2.6), [{ kind: "lowCut", hz: 420, slope: 24 }]), -1);

export const clank = (): Stereo => {
  const strike = eq(cut(pitched(struck("shelf3"), -2), 2.4, 1.9), [
    { kind: "lowCut", hz: 160, slope: 24 },
    { kind: "highShelf", hz: 1500, db: 5 },
  ]);
  const edge = eq(cut(pitched(struck("shelf6"), -2), 1.6, 1.3), [{ kind: "lowCut", hz: 500, slope: 24 }]);
  const boom = eq(cut(centered(pitched(struck("shelf4"), 0.6)), 2.6, 2), [{ kind: "highCut", hz: 170, slope: 24 }]);
  const scrape = eq(cut(pitched(struck("scrap2"), -5), 1.1, 0.9), [{ kind: "lowCut", hz: 700, slope: 24 }]);
  const joined = layer(
    { audio: normalize(strike), gainDb: 0 },
    { audio: normalize(edge), gainDb: -3 },
    { audio: normalize(boom), gainDb: -7 },
    { audio: normalize(scrape), gainDb: -9 },
  );
  return normalize(front(drive(normalize(joined), { shape: "tanh", gainDb: 7 }), -3.5, 0.006, 0.02), -1);
};

export const irons = (): Record<"low" | "mid" | "high" | "pipe", Stereo> => ({
  low: normalize(eq(cut(pitched(struck("shelf5"), -2), 0.5, 0.4), [{ kind: "lowCut", hz: 130, slope: 24 }]), -1),
  mid: normalize(eq(cut(pitched(struck("shelf6"), 3), 0.3, 0.24), [{ kind: "lowCut", hz: 300, slope: 24 }]), -1),
  high: normalize(eq(cut(pitched(struck("pole2"), 0.75), 0.24, 0.2), [{ kind: "lowCut", hz: 700, slope: 24 }]), -1),
  pipe: normalize(eq(cut(pitched(struck("pole1", { skipSec: 0.15 }), 0.37), 0.34, 0.3), [{ kind: "lowCut", hz: 900, slope: 24 }]), -1),
});
