import {
  clip,
  curve,
  db,
  drive,
  eq,
  fade,
  follow,
  gained,
  highpass,
  layer,
  lengthOf,
  linkedPeak,
  lowpass,
  mapStereo,
  normalize,
  pitched,
  rmsDb,
  scale,
  seconds,
  slice,
  toMono,
  toStereo,
  trimStart,
  varispeed,
  width,
  type Point,
  type Stereo,
} from "../../../common/src/index.ts";
import { asset, memo } from "./assets.ts";

type Audio = Float32Array | Stereo;

const attackOf = (name: string): Stereo => trimStart(asset(name), -26, 0.3);

const shaped = <T extends Audio>(audio: T, points: readonly Point[]): T => {
  const length = Math.min(lengthOf(audio), seconds(points.at(-1)?.[0] ?? 0));
  return scale(slice(audio, 0, length), curve(points, length));
};

const steady = (audio: Float32Array, releaseMs: number): Float32Array => {
  const level = follow(linkedPeak(audio), 0.2, releaseMs);
  const loudest = level.reduce((high, value) => Math.max(high, value), 0);
  return audio.map((value, index) => value / Math.max(level[index]!, loudest * 0.004));
};

const pitchFall = (length: number, points: ReadonlyArray<readonly [sec: number, frequency: number]>): Float32Array =>
  curve(points.map(([sec, frequency]): Point => [sec, Math.log2(frequency)]), length).map((value) => 2 ** value);

const loud = <T extends Audio>(audio: T, targetDb: number, sec: number): T =>
  scale(audio, db(targetDb - rmsDb(toStereo(audio), 0, Math.min(lengthOf(audio), seconds(sec)))));

const pressed = (audio: Stereo, pushDb: number, softness: number): Stereo =>
  normalize(clip(gained(normalize(audio, 0), pushDb), { ceilingDb: 0, softness, oversample: 8 }), -1);

const RING_HZ = 83.4;

const kickBody = (seconds_: number, fall: ReadonlyArray<readonly [number, number]>): Float32Array => {
  const ring = steady(lowpass(highpass(toMono(attackOf("kick/ring")), 45, 24), 120, 24), 30);
  const from = ring.findIndex((value, index) => index > seconds(0.012) && value <= 0 && ring[index + 1]! > 0);
  const tone = ring.slice(Math.max(0, from));
  const length = seconds(seconds_);
  const rate = pitchFall(length, fall).map((frequency) => frequency / RING_HZ);
  return varispeed(tone, rate);
};

export const kick = memo((): Stereo => {
  const body = shaped(
    kickBody(0.26, [
      [0, 560],
      [0.009, 340],
      [0.026, 185],
      [0.052, 118],
      [0.08, 92.5],
      [0.115, 68],
      [0.16, 52],
      [0.26, 46.25],
    ]),
    [
      [0, 0],
      [0.0006, 1],
      [0.03, 1],
      [0.09, 0.95],
      [0.13, 0.8],
      [0.17, 0.4],
      [0.205, 0.1],
      [0.23, 0],
    ],
  );
  const heavy = drive(body, { shape: "tanh", gainDb: 7, trimDb: -1 });
  const slap = shaped(eq(toMono(attackOf("kick/slap")), [{ kind: "lowCut", hz: 900, slope: 24 }]), [
    [0, 1],
    [0.012, 1],
    [0.045, 0.12],
    [0.08, 0],
  ]);
  const front = shaped(eq(toMono(attackOf("kick/front")), [{ kind: "lowCut", hz: 160, slope: 24 }, { kind: "highCut", hz: 2600, slope: 12 }]), [
    [0, 1],
    [0.03, 0.8],
    [0.09, 0],
  ]);
  const room = shaped(eq(attackOf("kick/room"), [{ kind: "lowCut", hz: 300, slope: 24 }]), [
    [0, 0.6],
    [0.05, 0.6],
    [0.16, 0],
  ]);
  const mix = layer(
    { audio: normalize(heavy, -1) },
    { audio: normalize(pressed(toStereo(slap), 12, 0.6), -5) },
    { audio: normalize(pressed(toStereo(front), 8, 0.6), -12) },
    { audio: normalize(room, -16) },
  );
  return fade(
    pressed(
      eq(mix, [
        { kind: "lowCut", hz: 32, slope: 24 },
        { kind: "bell", hz: 330, db: -2, q: 1.2 },
        { kind: "bell", hz: 3400, db: 3, q: 0.9 },
      ]),
      3,
      0.5,
    ),
    0,
    0.01,
  );
});

const SNARE_HZ = 213.6;

const snareBody = (): Float32Array => {
  const ring = steady(lowpass(highpass(toMono(attackOf("snare/fat")), 150, 36), 270, 36), 22);
  const from = ring.findIndex((value, index) => index > seconds(0.006) && value <= 0 && ring[index + 1]! > 0);
  const length = seconds(0.24);
  const rate = pitchFall(length, [
    [0, 420],
    [0.007, 290],
    [0.022, 214],
    [0.05, 190],
    [0.24, 185],
  ]).map((frequency) => frequency / SNARE_HZ);
  return varispeed(ring.slice(Math.max(0, from)), rate);
};

const flat = (audio: Stereo, releaseMs: number): Stereo => {
  const level = follow(linkedPeak(audio), 0.3, releaseMs);
  const loudest = level.reduce((high, value) => Math.max(high, value), 0);
  return mapStereo(audio, (channel) => channel.map((value, index) => value / Math.max(level[index]!, loudest * 0.002)));
};

export const snareTail = memo((): Stereo => {
  const wires = layer(
    { audio: loud(highpass(attackOf("snare/bright-low"), 900, 24), -20, 0.1) },
    { audio: loud(highpass(attackOf("snare/fat-low"), 900, 24), -21, 0.1) },
    { audio: loud(highpass(attackOf("clap/a"), 900, 24), -22, 0.06), delayMs: 1 },
  );
  const even = flat(slice(wires, 0, seconds(0.4)), 26);
  const air = flat(slice(highpass(attackOf("crash/a"), 5200, 24), 0, seconds(0.4)), 30);
  return pressed(
    layer(
      {
        audio: eq(even, [
          { kind: "bell", hz: 1200, db: -3, q: 0.8 },
          { kind: "highShelf", hz: 4200, db: 9 },
        ]),
      },
      { audio: air, gainDb: -3 },
    ),
    14,
    0.6,
  );
});

export const snare = memo((): Stereo => {
  const body = shaped(drive(snareBody(), { shape: "tanh", gainDb: 4 }), [
    [0, 0],
    [0.0008, 1],
    [0.045, 1],
    [0.08, 0.6],
    [0.12, 0.24],
    [0.18, 0],
  ]);
  const crack = pressed(
    shaped(eq(attackOf("snare/rim"), [{ kind: "lowCut", hz: 500, slope: 24 }, { kind: "bell", hz: 2600, db: 3, q: 0.8 }]), [
      [0, 1],
      [0.016, 1],
      [0.045, 0.2],
      [0.08, 0],
    ]),
    9,
    0.6,
  );
  const kit = pressed(
    shaped(eq(attackOf("snare/kit"), [{ kind: "lowCut", hz: 420, slope: 24 }]), [
      [0, 1],
      [0.05, 1],
      [0.14, 0.35],
      [0.2, 0],
    ]),
    10,
    0.6,
  );
  const tail = shaped(snareTail(), [
    [0, 0.45],
    [0.012, 0.75],
    [0.05, 1],
    [0.12, 0.92],
    [0.165, 0.45],
    [0.21, 0.12],
    [0.27, 0],
  ]);
  const room = shaped(flat(eq(attackOf("snare/kit-room"), [{ kind: "lowCut", hz: 700, slope: 24 }]), 60), [
    [0, 0],
    [0.02, 1],
    [0.12, 0.5],
    [0.26, 0],
  ]);
  const mix = layer(
    { audio: normalize(body, 0.5) },
    { audio: normalize(crack, -4) },
    { audio: normalize(kit, -9) },
    { audio: normalize(tail, -2.5) },
    { audio: width(normalize(room, -20), 1.4) },
  );
  return fade(
    pressed(
      eq(mix, [
        { kind: "lowCut", hz: 130, slope: 24 },
        { kind: "bell", hz: 480, db: -2, q: 1.1 },
      ]),
      4,
      0.5,
    ),
    0,
    0.02,
  );
});

const hatOf = (name: string, sec: number, lowHz: number): Stereo => {
  const raw = eq(attackOf(name), [
    { kind: "lowCut", hz: lowHz, slope: 24 },
    { kind: "bell", hz: 9000, db: 3, q: 0.6 },
  ]);
  const body = shaped(raw, [
    [0, 1],
    [sec * 0.3, 0.75],
    [sec * 0.7, 0.2],
    [sec, 0],
  ]);
  return normalize(clip(normalize(body, 5), { ceilingDb: 0, softness: 0.6 }), -1);
};

export const hats = memo((): Stereo[] => ["hat/a", "hat/b", "hat/c", "hat/d"].map((name) => width(hatOf(name, 0.062, 3000), 0.35)));
export const openHat = memo((): Stereo =>
  normalize(
    width(
      layer({ audio: hatOf("hat/open", 0.24, 2600), gainDb: 0 }, { audio: hatOf("hat/wide", 0.24, 3000), gainDb: -5 }),
      1.4,
    ),
    -1,
  ),
);

export const ghosts = memo((): Stereo[] =>
  ["ghost/a", "ghost/b", "ghost/c"].map((name) =>
    normalize(
      shaped(
        eq(pitched(attackOf(name), -1.5), [
          { kind: "lowCut", hz: 190, slope: 24 },
          { kind: "bell", hz: 4200, db: 4, q: 0.7 },
        ]),
        [
          [0, 1],
          [0.03, 0.8],
          [0.09, 0.2],
          [0.13, 0],
        ],
      ),
      -1,
    ),
  ),
);

export const rides = memo((): Stereo[] =>
  ["ride/a", "ride/b", "ride/c"].map((name) =>
    normalize(
      shaped(eq(attackOf(name), [{ kind: "lowCut", hz: 2400, slope: 24 }, { kind: "bell", hz: 7000, db: 3, q: 0.7 }]), [
        [0, 1],
        [0.06, 0.6],
        [0.3, 0.3],
        [0.7, 0],
      ]),
      -1,
    ),
  ),
);

export const crash = memo((): Stereo =>
  normalize(
    layer(
      { audio: eq(attackOf("crash/a"), [{ kind: "lowCut", hz: 500, slope: 24 }]), gainDb: 0 },
      { audio: eq(pitched(attackOf("crash/b"), -3), [{ kind: "lowCut", hz: 700, slope: 24 }]), gainDb: -4 },
      { audio: hatOf("hat/wide", 0.12, 1800), gainDb: 3 },
    ),
    -1,
  ),
);
