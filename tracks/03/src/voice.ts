import {
  clip,
  comb,
  curve,
  db,
  drive,
  highpass,
  hz,
  lowpass,
  lfo,
  mapStereo,
  noise,
  normalize,
  oscillate,
  random,
  SAW,
  scale,
  seconds,
  sine,
  SQUARE,
  squash,
  stereo,
  svf,
  type Point,
  type Signal,
  type Stereo,
} from "../../../common/src/index.ts";

export type Mouth = readonly [first: number, second: number, third: number, fourth: number];

export const STAR = {
  body: 0,
  crown: 150,
  e: [625, 1840, 2384, 3600],
  a: [720, 976, 2384, 3400],
} as const satisfies Record<string, number | Mouth>;

export const SHUT: Mouth = [290, 640, 2100, 3100];
export const TEETH: Mouth = [300, 2250, 2900, 3800];
export const ROUND: Mouth = [430, 760, 2300, 3200];

export type Path = ReadonlyArray<readonly [sec: number, mouth: Mouth]>;

const smooth = (points: readonly Point[], length: number): Float32Array => {
  const straight = curve(points, length);
  const out = new Float32Array(length);
  const reach = seconds(0.004);
  let total = 0;
  for (let index = -reach; index <= reach; index += 1) total += straight[Math.max(0, Math.min(length - 1, index))]!;
  for (let index = 0; index < length; index += 1) {
    out[index] = total / (reach * 2 + 1);
    total += straight[Math.min(length - 1, index + reach + 1)]! - straight[Math.max(0, index - reach)]!;
  }
  return out;
};

export const mouthCurves = (path: Path, length: number): Float32Array[] =>
  [0, 1, 2, 3].map((part) =>
    smooth(
      path.map(([sec, mouth]): Point => [sec, Math.log2(mouth[part]!)]),
      length,
    ).map((value) => 2 ** value),
  );

export type Bank = { gains: readonly [number, number, number, number]; sharp: readonly [number, number, number, number] };

const throat = (source: Float32Array, curves: readonly Float32Array[], bank: Bank): Float32Array => {
  const out = new Float32Array(source.length);
  curves.forEach((cutoff, part) => {
    const band = svf(source, "band", cutoff, bank.sharp[part]!);
    const gain = bank.gains[part]!;
    for (let index = 0; index < out.length; index += 1) out[index]! += band[index]! * gain;
  });
  return out;
};

const raise = (source: Float32Array, curves: readonly Float32Array[], boosts: readonly number[], q: number): Float32Array => {
  const out = source.slice();
  boosts.forEach((boost, part) => {
    if (boost === 0) return;
    const band = svf(source, "band", curves[part]!, q);
    const gain = db(boost) - 1;
    for (let index = 0; index < out.length; index += 1) out[index]! += band[index]! * gain;
  });
  return out;
};

const add = (...parts: ReadonlyArray<readonly [Float32Array, number]>): Float32Array => {
  const out = new Float32Array(parts[0]?.[0].length ?? 0);
  for (const [audio, gain] of parts) {
    for (let index = 0; index < out.length; index += 1) out[index]! += audio[index]! * gain;
  }
  return out;
};

const times = (audio: Float32Array, gain: Float32Array): Float32Array => audio.map((value, index) => value * gain[index]!);

export type Talk = {
  frequency: Signal;
  length: number;
  path: Path;
  level: readonly Point[];
  seed: string;
  cents?: number;
  breath?: number;
  flutter?: { rateHz: Signal; depth: number; tilt?: number };
  metal?: { ratio: number; index: readonly Point[] };
  gritDb?: number;
  crushDb?: number;
  bodyDb?: number;
  topHz?: Signal;
  boost?: number;
};

const phaseOf = (rate: Signal, length: number): Float32Array => {
  const out = new Float32Array(length);
  let phase = 0;
  for (let index = 0; index < length; index += 1) {
    out[index] = phase;
    phase += (typeof rate === "number" ? rate : rate[index]!) / 48000;
  }
  return out;
};

const ratioOf = (frequency: Signal, ratio: number): Signal =>
  typeof frequency === "number" ? frequency * ratio : frequency.map((value) => value * ratio);

export const talk = (options: Talk): Stereo => {
  const { frequency, length, path } = options;
  const curves = mouthCurves(path, length);
  const level = curve(options.level, length);
  const flutter = options.flutter;
  const wobble =
    flutter === undefined
      ? undefined
      : phaseOf(flutter.rateHz, length).map((phase) => {
          const turn = phase - Math.floor(phase);
          const tilt = flutter.tilt ?? 0.35;
          const shape = turn < tilt ? turn / tilt : 1 - (turn - tilt) / (1 - tilt);
          return shape * shape * (3 - 2 * shape);
        });
  const speak = (side: "left" | "right"): Float32Array => {
    const dice = random(options.seed + "/" + side);
    const metal = options.metal;
    const bendy =
      metal === undefined
        ? undefined
        : times(sine(ratioOf(frequency, metal.ratio), length, { phase: 0.1 }), curve(metal.index, length));
    const cents = options.cents ?? 3;
    const tones = [0, -1, 1].map((place, index) =>
      oscillate(index === 0 ? SAW : SAW, ratioOf(frequency, 2 ** ((place * cents * (0.8 + 0.4 * dice.next())) / 1200)), length, {
        phase: index === 0 ? 0 : dice.next(),
        ...(bendy === undefined ? {} : { phaseMod: bendy }),
      }),
    );
    const under = oscillate(SQUARE, ratioOf(frequency, 0.5), length, { phase: 0.25 });
    const air = highpass(noise(length, dice), 900, 12);
    let source = add([tones[0]!, 0.6], [tones[1]!, 0.34], [tones[2]!, 0.34], [under, 0.16], [air, options.breath ?? 0.03]);
    if (wobble !== undefined && flutter !== undefined) {
      source = source.map((value, index) => value * (1 - flutter.depth * (1 - wobble[index]!)));
    }
    source = drive(source, { shape: "tanh", gainDb: 6, bias: 0.12 });
    const moved =
      wobble === undefined || flutter === undefined
        ? curves
        : curves.map((values, part) =>
            part > 1 ? values : values.map((value, index) => value * 2 ** ((wobble[index]! - 0.5) * flutter.depth * 0.7)),
          );
    const vocal = throat(source, moved, { gains: [1, 1.15, 0.7, 0.4], sharp: [4.5, 8, 8, 6] });
    const chest = lowpass(source, 300, 12);
    let voice = add([vocal, 1.5], [chest, db(options.bodyDb ?? -8)]);
    voice = drive(voice, { shape: "tanh", gainDb: options.gritDb ?? 14, bias: 0.08 });
    voice = raise(voice, moved, [7, 10, 5, 0].map((value) => value * (options.boost ?? 1)), 3.2);
    voice = drive(voice, { shape: "soft", gainDb: options.crushDb ?? 4 });
    voice = lowpass(voice, options.topHz ?? 7800, 12);
    return times(voice, level);
  };
  return { left: speak("left"), right: speak("right") };
};

export const narrowLow = (audio: Stereo, belowHz: number, amount = 1): Stereo => {
  const length = audio.left.length;
  const middle = new Float32Array(length);
  const side = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    middle[index] = 0.5 * (audio.left[index]! + audio.right[index]!);
    side[index] = 0.5 * (audio.left[index]! - audio.right[index]!);
  }
  const wide = highpass(side, belowHz, 24);
  const out = stereo(length);
  for (let index = 0; index < length; index += 1) {
    out.left[index] = middle[index]! + wide[index]! * amount;
    out.right[index] = middle[index]! - wide[index]! * amount;
  }
  return out;
};

export { clip, comb, hz, lfo, mapStereo, normalize, scale, squash };
