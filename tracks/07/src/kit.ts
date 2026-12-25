import { fileURLToPath } from "node:url";
import {
  chop,
  clip,
  comb,
  compress,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  layer,
  lowpass,
  mapStereo,
  mixInto,
  normalize,
  pitched,
  random,
  sample,
  scale,
  seconds,
  slice,
  SR,
  stereo,
  sum,
  toMono,
  toStereo,
  transient,
  trimStart,
  varispeed,
  width,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";

const SAMPLES = fileURLToPath(new URL("../assets/samples/", import.meta.url));

export const raw = (name: string): Stereo => sample(SAMPLES + name + ".wav");

const memo = new Map<string, unknown>();

export const once = <T>(key: string, make: () => T): T => {
  const known = memo.get(key);
  if (known !== undefined) return known as T;
  const made = make();
  memo.set(key, made);
  return made;
};

const mono = (audio: Stereo): Stereo => toStereo(toMono(audio));

export const decay = (audio: Stereo, points: ReadonlyArray<readonly [ms: number, levelDb: number]>): Stereo => {
  const length = Math.min(audio.left.length, seconds((points.at(-1)?.[0] ?? 0) / 1000));
  const shape = curve(
    points.map(([ms, level]) => [ms / 1000, level] as const),
    length,
  );
  for (let index = 0; index < length; index += 1) shape[index] = db(shape[index]!);
  return fade(scale(slice(audio, 0, length), shape), 0, 0.006);
};

export const cutAt = (audio: Stereo, fromSec: number, lengthSec: number, fadeSec = 0.01): Stereo =>
  fade(slice(audio, seconds(fromSec), seconds(fromSec + lengthSec)), 0.0008, fadeSec);

export const kick = (): Stereo =>
  once("kick", () => {
    const body = decay(lowpass(pitched(mono(trimStart(raw("kick-body"))), 2.75), 2600, 12), [
      [0, 0],
      [22, 0],
      [55, -3],
      [95, -9],
      [140, -18],
      [185, -34],
      [215, -56],
    ]);
    const beater = decay(highpass(pitched(mono(trimStart(raw("kick-beater"))), 2.5), 170, 12), [
      [0, 0],
      [30, -4],
      [80, -26],
      [110, -50],
    ]);
    const click = decay(highpass(mono(trimStart(raw("kick-click"))), 1800, 24), [
      [0, 0],
      [7, -3],
      [22, -24],
      [34, -50],
    ]);
    const stacked = layer(
      { audio: body, gainDb: 0 },
      { audio: beater, gainDb: -4 },
      { audio: click, gainDb: -3 },
    );
    const shaped = eq(drive(stacked, { shape: "soft", gainDb: 3.5 }), [
      { kind: "lowCut", hz: 34, slope: 12 },
      { kind: "bell", hz: 66, db: -1.5, q: 1.4 },
      { kind: "bell", hz: 122, db: 3.5, q: 1 },
      { kind: "bell", hz: 420, db: 2.5, q: 0.7 },
      { kind: "bell", hz: 3400, db: 1.5, q: 0.9 },
    ]);
    return normalize(clip(normalize(shaped, 2.2), { ceilingDb: 0, softness: 0.4 }), 0);
  });

export const snare = (semitones: number): Stereo =>
  once("snare/" + String(semitones), () => {
    const rim = decay(pitched(mono(trimStart(raw("snare-rim"))), semitones), [
      [0, 0],
      [14, 0],
      [45, -5],
      [90, -11],
      [150, -20],
      [260, -52],
    ]);
    const pearl = decay(highpass(pitched(mono(trimStart(raw("snare-pearl"))), semitones), 420, 12), [
      [0, 0],
      [25, -3],
      [70, -14],
      [130, -34],
      [170, -56],
    ]);
    const snap = decay(highpass(trimStart(raw("snare-snap")), 900, 12), [
      [0, -2],
      [14, 0],
      [60, -6],
      [120, -13],
      [210, -26],
      [290, -56],
    ]);
    const crack = decay(highpass(trimStart(raw("snare-crack")), 2400, 12), [
      [0, -4],
      [22, 0],
      [70, -9],
      [130, -24],
      [180, -50],
    ]);
    const stacked = layer(
      { audio: rim, gainDb: 0 },
      { audio: pearl, gainDb: -5 },
      { audio: snap, gainDb: -4 },
      { audio: crack, gainDb: -7 },
    );
    const shaped = eq(drive(transient(stacked, { attackDb: 2.5, sustainDb: -2 }), { shape: "soft", gainDb: 5 }), [
      { kind: "lowCut", hz: 160, slope: 24 },
      { kind: "bell", hz: 200 * 2 ** ((semitones - 1) / 12), db: -5.5, q: 1.4 },
      { kind: "bell", hz: 430, db: -2.5, q: 1.1 },
      { kind: "bell", hz: 1900, db: 3.5, q: 0.7 },
      { kind: "highShelf", hz: 6000, db: 5 },
    ]);
    return normalize(clip(normalize(width(shaped, 0.6), 3), { ceilingDb: 0, softness: 0.4 }), 0);
  });

export const ghosts = (semitones: number): readonly Stereo[] =>
  once("ghosts/" + String(semitones), () =>
    [1, 2, 3, 4, 5].map((index) =>
      normalize(
        eq(
          decay(pitched(mono(trimStart(raw("ghost-" + String(index)))), semitones + (index % 2 === 0 ? 0.3 : -0.2)), [
            [0, 0],
            [20, -2],
            [60, -13],
            [110, -30],
            [150, -54],
          ]),
          [
            { kind: "lowCut", hz: 190, slope: 12 },
            { kind: "bell", hz: 480, db: -3, q: 1 },
            { kind: "highShelf", hz: 5000, db: 3 },
          ],
        ),
        0,
      ),
    ),
  );

const TWO = (value: number): string => String(value).padStart(2, "0");

export const hatClosed = (): readonly Stereo[] =>
  once("hats", () =>
    Array.from({ length: 12 }, (_, index) =>
      normalize(
        eq(
          decay(trimStart(raw("hat-" + TWO(index + 1))), [
            [0, 0],
            [28, -3],
            [70, -14],
            [120, -34],
            [160, -56],
          ]),
          [
            { kind: "lowCut", hz: 420, slope: 24 },
            { kind: "bell", hz: 5200, db: -1.5, q: 1 },
          ],
        ),
        0,
      ),
    ),
  );

export const hatOpen = (): Stereo =>
  once("open", () =>
    normalize(
      eq(
        decay(trimStart(raw("hat-half-3")), [
          [0, 0],
          [60, -3],
          [150, -10],
          [230, -26],
          [300, -56],
        ]),
        [{ kind: "lowCut", hz: 700, slope: 24 }],
      ),
      0,
    ),
  );

export const ride = (): Stereo =>
  once("ride", () =>
    normalize(
      eq(
        layer(
          { audio: decay(trimStart(raw("ride-bow")), [[0, 0], [120, -5], [500, -16], [900, -34], [1100, -60]]), gainDb: 0 },
          { audio: decay(trimStart(raw("ride-bell")), [[0, 0], [60, -10], [300, -30], [500, -60]]), gainDb: -9 },
        ),
        [
          { kind: "lowCut", hz: 520, slope: 24 },
          { kind: "bell", hz: 3000, db: -2, q: 1 },
          { kind: "highShelf", hz: 9000, db: 2 },
        ],
      ),
      0,
    ),
  );

export const crash = (index: 1 | 2 | 3): Stereo =>
  once("crash/" + String(index), () => {
    const body = eq(trimStart(raw("crash-" + String(index)), -26), [{ kind: "lowCut", hz: 260, slope: 24 }]);
    const edge = decay(highpass(trimStart(raw("splash"), -26), 900, 24), [[0, 0], [25, -5], [90, -22], [160, -60]]);
    const length = body.left.length;
    const bloom = curve([[0, 1.9], [0.012, 1.7], [0.09, 1]], length);
    return normalize(layer({ audio: normalize(scale(body, bloom), 0), gainDb: 0 }, { audio: normalize(edge, 0), gainDb: -1 }), 0);
  });

const RIFFLE_AT = [0.532, 0.611, 0.683, 0.742, 0.808, 0.871, 0.934, 1.003, 1.066, 1.128, 1.19, 1.262] as const;

export const onsets = (audio: Stereo, count: number, gapMs: number, lowHz = 1500): number[] => {
  const bright = toMono(highpass(audio, lowHz, 24));
  const hop = 48;
  const energy: number[] = [];
  for (let at = 0; at + hop < bright.length; at += hop) {
    let total = 0;
    for (let index = 0; index < hop; index += 1) total += bright[at + index]! ** 2;
    energy.push(Math.sqrt(total / hop));
  }
  const rises = energy.map((value, index) => [Math.max(0, value - (energy[index - 2] ?? 0)), index] as const);
  const chosen: number[] = [];
  for (const [rise, index] of rises.toSorted((first, second) => second[0] - first[0])) {
    if (chosen.length >= count || rise <= 0) break;
    if (chosen.every((other) => Math.abs(other - index) * hop > (gapMs / 1000) * SR)) chosen.push(index);
  }
  return chosen.map((index) => Math.max(0, (index - 2) * hop)).toSorted((first, second) => first - second);
};

export const cardFlicks = (): readonly Stereo[] =>
  once("cards", () => {
    const source = raw("cards-shuffle");
    const deck = raw("cards-riffle");
    const pieces = [
      ...onsets(source, 8, 90).map((at) => ({ audio: source, at })),
      ...onsets(slice(deck, 0, seconds(1.8)), 8, 60).map((at) => ({ audio: deck, at })),
    ];
    return pieces.map(({ audio, at }) =>
      normalize(
        eq(
          decay(slice(audio, at, at + seconds(0.12)), [
            [0, 0],
            [18, -2],
            [45, -14],
            [80, -36],
            [100, -60],
          ]),
          [
            { kind: "lowCut", hz: 700, slope: 24 },
            { kind: "highShelf", hz: 7000, db: 2 },
          ],
        ),
        0,
      ),
    );
  });

export const cardRiffle = (): Stereo =>
  once("riffle", () => {
    const deck = raw("cards-riffle");
    return normalize(eq(fade(slice(deck, seconds(0.42), seconds(1.72)), 0.05, 0.03), [{ kind: "lowCut", hz: 350, slope: 24 }]), 0);
  });

export const boxTap = (index: 1 | 2 | 3 | 4 | 5, semitones = 0): Stereo =>
  once("tap/" + String(index) + "/" + semitones.toFixed(2), () =>
    normalize(
      decay(pitched(mono(trimStart(raw("box-tap-" + String(index)))), semitones), [
        [0, 0],
        [60, -4],
        [140, -18],
        [220, -40],
        [260, -60],
      ]),
      0,
    ),
  );

export const RIFFLE_SPOTS = RIFFLE_AT;

const front = (audio: Stereo, cutMs: number): Stereo => fade(slice(audio, seconds(cutMs / 1000)), 0.0004, 0);

export const thud = (): Stereo =>
  once("thud", () => {
    const box = cutAt(raw("box-heavy"), 2.40, 0.9, 0.3);
    const cajon = trimStart(raw("cajon-low"));
    const low = trimStart(raw("box-low"));
    const stacked = layer(
      { audio: front(lowpass(pitched(mono(trimStart(box, -24)), -3), 1600, 12), 9), gainDb: -1 },
      { audio: front(pitched(cajon, -3.7), 3), gainDb: 0 },
      { audio: front(pitched(low, -7), 2), gainDb: -3 },
      { audio: decay(lowpass(front(pitched(mono(trimStart(raw("kick-body"))), 1), 1), 700, 12), [[0, 0], [40, -4], [90, -20], [130, -60]]), gainDb: -3 },
    );
    return normalize(eq(stacked, [{ kind: "lowCut", hz: 38, slope: 24 }]), 0);
  });

export const strikeLayers = (
  grid: Grid,
  events: readonly Hit[],
  layers: readonly Stereo[],
  options: { velocityDb?: number; pan?: (hit: Hit, index: number) => number; wander?: number; seed: string; rests?: (hit: Hit) => boolean },
): Stereo => {
  const out = stereo(grid.length);
  const chance = random(options.seed);
  const range = options.velocityDb ?? 18;
  events.toSorted((first, second) => first.step - second.step).forEach((hit, index) => {
    const wanted = Math.min(1, hit.vel) * (layers.length - 1) + chance.range(-1, 1) * (options.wander ?? 1.2);
    const audio = layers[Math.max(0, Math.min(layers.length - 1, Math.round(wanted)))];
    const gainDb = (Math.min(1, hit.vel) - 1) * range + chance.range(-0.8, 0.8);
    if (audio === undefined || options.rests?.(hit) === true) return;
    mixInto(out, audio, grid.sample(hit.step), {
      gain: db(gainDb),
      pan: options.pan?.(hit, index) ?? 0,
    });
  });
  return out;
};

export const SLICE_LEAD = 0.003;
const PLAYED_LATE = 0.0155;

export const breakSlices = (name: "break-a" | "break-c", bpm: number): readonly Stereo[] =>
  once("break/" + name, () => {
    const bars = 64;
    const speed = bpm / 160;
    const total = Math.round((60 / 160 / 4) * SR * bars);
    const start = seconds(PLAYED_LATE - SLICE_LEAD * speed);
    const quick = varispeed(sum(slice(raw(name), start, start + total), stereo(total)), speed);
    const thin = eq(compress(highpass(quick, 380, 24), { thresholdDb: -26, ratio: 4, attackMs: 8, releaseMs: 70, makeupDb: 8 }), [
      { kind: "bell", hz: 900, db: -3, q: 0.8 },
      { kind: "highShelf", hz: 7000, db: 2 },
    ]);
    return chop(normalize(thin, 0), bars, { fadeMs: 2 });
  });

const punctual = (piece: Stereo): Stereo => {
  const [first = 0] = onsets(piece, 1, 60);
  const late = first - seconds(SLICE_LEAD - 0.001);
  return late > 0 && first < seconds(0.026) ? slice(piece, late) : piece;
};

export const lowBreak = (bpm: number): readonly Stereo[] =>
  once("break/low", () =>
    breakSlices("break-c", bpm).map((piece) => {
      const lower = fade(slice(pitched(punctual(piece), -4), 0, piece.left.length), 0.003, 0.004);
      return eq(drive(lower, { shape: "tube", gainDb: 9, bias: 0.1, trimDb: -3 }), [
        { kind: "lowCut", hz: 260, slope: 24 },
        { kind: "bell", hz: 620, db: 3, q: 0.8 },
        { kind: "highCut", hz: 9000, slope: 12 },
      ]);
    }),
  );

export const tok = (semitones: number, dark: boolean): Stereo =>
  once(["tok", semitones, dark].join("/"), () => {
    const strikeBody = mono(trimStart(raw("box-tap-2")));
    const pitch = 261.63 * 2 ** (semitones / 12);
    const source = decay(highpass(pitched(strikeBody, 2), 200, 24), [[0, 0], [30, -6], [90, -30], [120, -60]]);
    const long = stereo(seconds(0.42));
    mixInto(long, source, 0);
    const ringing = comb(long, pitch, { feedback: 0.955, dampingHz: dark ? 1500 : 3600, mix: 0.9 });
    const second = comb(long, pitch * 2.756, { feedback: 0.9, dampingHz: dark ? 1800 : 5200, mix: 0.9 });
    const body = decay(layer({ audio: ringing, gainDb: 0 }, { audio: second, gainDb: -7 }, { audio: long, gainDb: -2 }), [
      [0, 0],
      [60, -3],
      [180, -13],
      [320, -30],
      [420, -60],
    ]);
    return normalize(eq(drive(normalize(body, 0), { shape: "soft", gainDb: 4 }), [{ kind: "lowCut", hz: 190, slope: 24 }, { kind: "highCut", hz: dark ? 2600 : 8000, slope: 12 }]), 0);
  });

export const spread = (audio: Stereo, amount: number): Stereo => width(audio, amount);

export const blank = (lengthSec: number): Stereo => stereo(seconds(lengthSec));

export const place = (target: Stereo, audio: Stereo, atSample: number, gainDb: number, pan = 0): void =>
  mixInto(target, audio, atSample, { gain: db(gainDb), pan });

export { mapStereo, sum };
