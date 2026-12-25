import { fileURLToPath } from "node:url";
import {
  clip,
  comb,
  compress,
  cored,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  knocks,
  layer,
  lowpass,
  midi,
  mixInto,
  normalize,
  reverb,
  sample,
  scale,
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
  type EqMove,
  type Point,
  type Stereo,
} from "../../../common/src/index.ts";

export const F0 = hz(midi("F0"));
export const F1 = hz(midi("F1"));
export const F2 = hz(midi("F2"));
export const F3 = hz(midi("F3"));
export const F4 = hz(midi("F4"));
export const F5 = hz(midi("F5"));
export const F6 = hz(midi("F6"));

const held = new Map<string, unknown>();

export const once = <T>(name: string, make: () => T): T => {
  if (!held.has(name)) held.set(name, make());
  return held.get(name) as T;
};

export const asset = (path: string): Stereo => sample(fileURLToPath(new URL("../assets/" + path, import.meta.url)));

export const cut = (path: string, fromSec: number, lengthSec: number, fadeOutSec = lengthSec * 0.4): Stereo =>
  fade(slice(asset(path), Math.round(fromSec * SR), Math.round((fromSec + lengthSec) * SR)), 0.0004, fadeOutSec);

export const tune = (source: Stereo, heard: number, wanted: number): Stereo => varispeed(source, wanted / heard);

export const shape = (source: Stereo, points: readonly Point[]): Stereo => {
  const end = points[points.length - 1]?.[0] ?? 0;
  const length = Math.min(source.left.length, Math.round(end * SR));
  return scale(slice(source, 0, length), curve(points, length));
};

const dive = (source: Stereo, ratio: number, timeSec: number, lengthSec: number): Stereo => {
  const rate = Float32Array.from({ length: Math.round(lengthSec * SR) }, (_, index) => 1 + ratio * Math.exp(-index / (timeSec * SR)));
  return varispeed(source, rate);
};

const centered = (source: Stereo): Stereo => toStereo(toMono(source));

const PACK = "packs/dnb-essentials/D_B Essentials/Drum Hits/";

const LOW_CUT: EqMove = { kind: "lowCut", hz: 30, slope: 24 };

const crossings = (audio: Float32Array, untilSec: number): number[] => {
  const found = [0];
  let sign = Math.sign(audio[0]!) || 1;
  const end = Math.min(audio.length, Math.round(untilSec * SR));
  for (let index = 1; index < end; index += 1) {
    const now = Math.sign(audio[index]!) || sign;
    if (now === sign) continue;
    const before = audio[index - 1]!;
    const exact = index - 1 + before / (before - audio[index]!);
    if (exact - found[found.length - 1]! > 0.0022 * SR) {
      found.push(exact);
      sign = now;
    }
  }
  return found;
};

type Swept = { settleHz: number; startRatio: number; dropSec: number; lengthSec: number; turns: number };

const swept = (source: Stereo, options: Swept): Stereo => {
  const low = lowpass(toMono(source), 200, 24);
  const zeros = crossings(low, 0.2).slice(1, options.turns + 2);
  const last = zeros.length - 1;
  const gains = zeros.slice(0, last).map((start, turn) => {
    let top = 0;
    for (let index = Math.floor(start); index < zeros[turn + 1]!; index += 1) top = Math.max(top, Math.abs(low[index]!));
    return 1 / Math.max(top, 1e-4);
  });
  const length = Math.round(options.lengthSec * SR);
  const out = new Float32Array(length);
  let half = 0;
  for (let index = 0; index < length; index += 1) {
    const whole = Math.floor(half);
    const turn = whole < last ? whole : last - 2 + ((whole - last) % 2);
    const position = zeros[turn]! + (zeros[turn + 1]! - zeros[turn]!) * (half - whole);
    const base = Math.floor(position);
    const rest = position - base;
    out[index] = ((low[base] ?? 0) * (1 - rest) + (low[base + 1] ?? 0) * rest) * gains[turn]!;
    half += (2 * options.settleHz * (1 + (options.startRatio - 1) * Math.exp(-index / SR / options.dropSec))) / SR;
  }
  return toStereo(out);
};

const gritty = (body: Stereo, gainDb: number, lengthSec: number): Stereo =>
  shape(highpass(drive(normalize(body, 0), { shape: "hard", gainDb, oversample: 8 }), 300, 24), [[0, 1], [lengthSec * 0.3, 0.8], [lengthSec, 0, 2]]);

export const struck = (source: Stereo, windowSec = 0.012): Stereo => {
  const mono = toMono(source);
  const hop = 24;
  let best = 0;
  let steepest = 0;
  for (let start = hop; start < windowSec * SR; start += hop / 2) {
    let after = 0;
    let before = 0;
    for (let index = 0; index < hop; index += 1) {
      after += (mono[start + index] ?? 0) ** 2;
      before += (mono[start - hop + index] ?? 0) ** 2;
    }
    const rise = Math.sqrt(after) - Math.sqrt(before);
    if (rise > steepest) {
      steepest = rise;
      best = start;
    }
  }
  return fade(slice(source, Math.max(0, best - 12)), 0.0003, 0);
};

export const kick = (): Stereo =>
  once("kick", () => {
    const body = shape(
      swept(trimStart(asset("kick/bass-drum-1.wav"), -34, 0.2), { settleHz: F2, startRatio: 3.1, dropSec: 0.0105, lengthSec: 0.24, turns: 8 }),
      [[0, 1.35], [0.007, 1.15], [0.028, 0.74], [0.15, 0, 1.6]],
    );
    const knock = shape(
      highpass(centered(trimStart(asset("kick/24-inch-1.flac"), -34, 0.2)), 210, 24),
      [[0, 1], [0.012, 0.9], [0.06, 0, 3]],
    );
    const stone = struck(shape(highpass(centered(cut("rock/stones.mp3", 0.375, 0.05, 0.03)), 1600, 12), [[0, 1], [0.006, 1], [0.03, 0, 3]]));
    const mixed = layer(
      { audio: normalize(body, -1) },
      { audio: normalize(gritty(body, 14, 0.055), -1), gainDb: -8 },
      { audio: normalize(knock, -1), gainDb: -4 },
      { audio: normalize(stone, -1), gainDb: 0 },
    );
    const driven = drive(normalize(mixed, -1), { shape: "tanh", gainDb: 5, trimDb: 0 });
    return normalize(
      clip(
        eq(driven, [LOW_CUT, { kind: "bell", hz: 320, db: -2, q: 1 }, { kind: "highShelf", hz: 2200, db: 10 }]),
        { ceilingDb: -4, softness: 0.45 },
      ),
      0,
    );
  });

export const kickHeavy = (): Stereo =>
  once("kick-heavy", () => {
    const body = shape(
      swept(trimStart(asset("kick/bass-drum-2.wav"), -34, 0.2), { settleHz: F2, startRatio: 3.6, dropSec: 0.0125, lengthSec: 0.34, turns: 8 }),
      [[0, 1.35], [0.009, 1.15], [0.045, 0.8], [0.23, 0, 1.8]],
    );
    const knock = shape(
      highpass(centered(trimStart(asset("kick/24-inch-2.flac"), -34, 0.2)), 180, 24),
      [[0, 1], [0.016, 0.9], [0.08, 0, 3]],
    );
    const crack = struck(shape(highpass(centered(cut("ice/breaking.mp3", 25.079, 0.08, 0.04)), 1100, 12), [[0, 1], [0.01, 1], [0.035, 0, 3]]));
    const mixed = layer(
      { audio: normalize(body, -1) },
      { audio: normalize(gritty(body, 20, 0.09), -1), gainDb: -6 },
      { audio: normalize(knock, -1), gainDb: -3 },
      { audio: normalize(crack, -1), gainDb: 1 },
    );
    const driven = drive(normalize(mixed, -1), { shape: "tube", gainDb: 10, trimDb: 0 });
    return normalize(
      clip(
        eq(driven, [LOW_CUT, { kind: "bell", hz: 340, db: -1, q: 1 }, { kind: "highShelf", hz: 2200, db: 9 }]),
        { ceilingDb: -4, softness: 0.45 },
      ),
      0,
    );
  });

const room = (source: Stereo, decaySec: number, wetDb: number, gateSec: number): Stereo => {
  const length = Math.round((gateSec + 0.12) * SR);
  const padded = stereo(length);
  padded.left.set(source.left.subarray(0, length));
  padded.right.set(source.right.subarray(0, length));
  const wet = reverb(padded, { decaySec, size: 0.55, preDelayMs: 4, dampHz: 6500, lowCutHz: 260, motion: 2 });
  const gated = scale(wet, curve([[0, 1], [gateSec, 1], [gateSec + 0.1, 0, 2]], length));
  return sum(padded, scale(gated, db(wetDb)));
};

const sustained = (source: Stereo, sustainDb: number): Stereo =>
  normalize(clip(transient(normalize(source, -1), { attackDb: 0, sustainDb }), { ceilingDb: -3, softness: 0.5 }), -1);

export const snare = (): Stereo =>
  once("snare", () => {
    const crack = shape(
      highpass(tune(sum(asset("snare/rim-14-1.flac"), scale(asset("snare/rim-14-under.flac"), 0.5)), 342.3, F4), 170, 12),
      [[0, 1], [0.05, 1], [0.22, 0, 3]],
    );
    const body = shape(
      dive(tune(centered(trimStart(asset("snare/timpani.wav"), -30, 0.2)), 181.3, F3), 0.8, 0.01, 0.4),
      [[0, 1], [0.09, 1], [0.26, 0, 3]],
    );
    const thump = shape(
      highpass(tune(centered(asset("snare/rim-13.flac")), 168, F3), 130, 24),
      [[0, 1], [0.05, 1], [0.18, 0, 3]],
    );
    const wires = shape(
      highpass(sum(asset("snare/wires-16.flac"), asset("snare/wires-16-under.flac")), 900, 12),
      [[0, 0.8], [0.14, 0.8], [0.36, 0, 3]],
    );
    const hands = shape(highpass(asset("snare/clap-1.wav"), 700, 12), [[0, 1], [0.06, 1], [0.2, 0, 3]]);
    const slap = shape(highpass(asset("snare/slapstick-1.wav"), 1200, 12), [[0, 1], [0.012, 1], [0.05, 0, 3]]);
    const ice = shape(highpass(cut("ice/cracks.mp3", 12.563, 0.12, 0.05), 2500, 12), [[0, 1], [0.03, 1], [0.11, 0, 3]]);
    const weight = shape(highpass(tune(struck(sample(PACK + "D_B Snare 14.wav"), 0.04), 167, F3), 120, 24), [[0, 1], [0.12, 1], [0.32, 0, 3]]);
    const spray = shape(highpass(struck(sample(PACK + "D_B Snare 15.wav")), 1800, 12), [[0, 1], [0.14, 1], [0.34, 0, 3]]);
    const mixed = layer(
      { audio: normalize(crack, -1) },
      { audio: normalize(body, -1), gainDb: -2.5 },
      { audio: normalize(thump, -1), gainDb: -6 },
      { audio: normalize(wires, -1), gainDb: -8 },
      { audio: normalize(hands, -1), gainDb: -8, delayMs: 1 },
      { audio: normalize(slap, -1), gainDb: -9 },
      { audio: normalize(ice, -1), gainDb: -10 },
      { audio: normalize(weight, -1), gainDb: -1 },
      { audio: normalize(spray, -1), gainDb: -3 },
    );
    const packed = compress(normalize(mixed, -1), { thresholdDb: -26, ratio: 4, attackMs: 3, releaseMs: 150, makeupDb: 9 });
    const driven = drive(packed, { shape: "tanh", gainDb: 5, trimDb: -1 });
    const toned = eq(driven, [
      { kind: "lowCut", hz: 120, slope: 24 },
      { kind: "bell", hz: F3, db: 3, q: 2 },
      { kind: "bell", hz: 420, db: -3, q: 1.2 },
      { kind: "highShelf", hz: 5000, db: 3 },
    ]);
    return normalize(clip(room(cored(sustained(toned, 8), { hz: F3, mixDb: -9 }), 0.5, -11, 0.34), { ceilingDb: -7, softness: 0.4 }), 0);
  });

export const snareHeavy = (): Stereo =>
  once("snare-heavy", () => {
    const crack = shape(
      highpass(tune(sum(asset("snare/rim-14-2.flac"), scale(asset("snare/rim-14-under.flac"), 0.6)), 342.2, F4), 150, 12),
      [[0, 1], [0.07, 1], [0.28, 0, 3]],
    );
    const body = shape(
      dive(tune(centered(trimStart(asset("snare/timpani.wav"), -30, 0.2)), 181.3, F3), 1.2, 0.012, 0.4),
      [[0, 1], [0.06, 1], [0.22, 0, 3]],
    );
    const deep = shape(tune(centered(asset("snare/deep-18.flac")), 166.1, F3), [[0, 1], [0.05, 1], [0.2, 0, 3]]);
    const breaking = shape(highpass(cut("ice/breaking.mp3", 15.418, 0.3, 0.15), 500, 12), [[0, 1], [0.1, 0.9], [0.28, 0, 3]]);
    const slab = shape(highpass(cut("ice/slow-crack.mp3", 10.183, 0.4, 0.2), 1500, 12), [[0, 1], [0.08, 0.7], [0.32, 0, 3]]);
    const hands = shape(highpass(asset("snare/clap-2.wav"), 600, 12), [[0, 1], [0.08, 1], [0.24, 0, 3]]);
    const slap = struck(shape(highpass(tune(asset("snare/rim-14-1.flac"), 342.3, F4), 380, 12), [[0, 1], [0.012, 1], [0.05, 0, 3]]));
    const mixed = layer(
      { audio: normalize(crack, -1) },
      { audio: normalize(body, -1), gainDb: -1.5 },
      { audio: normalize(deep, -1), gainDb: -4 },
      { audio: normalize(breaking, -1), gainDb: -5 },
      { audio: normalize(slab, -1), gainDb: -9 },
      { audio: normalize(hands, -1), gainDb: -6, delayMs: 2 },
    );
    const packed = compress(normalize(mixed, -1), { thresholdDb: -26, ratio: 4, attackMs: 3, releaseMs: 150, makeupDb: 9 });
    const driven = drive(packed, { shape: "tube", gainDb: 8, trimDb: -1 });
    const toned = eq(driven, [
      { kind: "lowCut", hz: 110, slope: 24 },
      { kind: "bell", hz: F3, db: 3, q: 2 },
      { kind: "bell", hz: 450, db: -3, q: 1.2 },
      { kind: "highShelf", hz: 4500, db: 3 },
    ]);
    return normalize(clip(room(cored(layer({ audio: sustained(toned, 9) }, { audio: normalize(slap, -1), gainDb: 1 }), { hz: F3, mixDb: -9, take: 3 }), 0.9, -9, 0.42), { ceilingDb: -7, softness: 0.4 }), 0);
  });

export const ghosts = (): Stereo[] =>
  once("ghosts", () =>
    [1, 2, 3, 4].map((index) =>
      normalize(
        shape(highpass(tune(asset("snare/ghost-" + String(index) + ".flac"), 178, F3), 150, 12), [[0, 1], [0.04, 0.9], [0.13, 0, 3]]),
        -1,
      ),
    ),
  );

const hatFrom = (path: string, lengthSec: number): Stereo =>
  normalize(shape(highpass(trimStart(asset(path), -9, 0.8), 900, 12), [[0, 1], [lengthSec * 0.35, 0.8], [lengthSec, 0, 3]]), -1);

export const hatsClosed = (): Stereo[] =>
  once("hats-closed", () => ["3-1", "3-2", "4-1", "4-2", "4-3"].map((name) => hatFrom("hat/closed-" + name + ".flac", 0.075)));

export const hatsLoud = (): Stereo[] =>
  once("hats-loud", () => ["6-1", "6-2"].map((name) => hatFrom("hat/closed-" + name + ".flac", 0.16)));

export const plates = (): Stereo[] =>
  once("plates", () => ["stack-1", "stack-2"].map((name) => normalize(highpass(hatFrom("hat/" + name + ".flac", 0.2), 1500, 12), -1)));

export const stackLoud = (): Stereo => once("stack-loud", () => hatFrom("hat/stack-loud.flac", 1.2));

export const shakers = (): Stereo[] =>
  once("shakers", () =>
    ["down-1", "up-1", "down-2", "up-2"].map((name) =>
      normalize(shape(highpass(trimStart(asset("shaker/" + name + ".wav"), -7, 4), 1500, 12), [[0, 0.3], [0.004, 1], [0.03, 0.9], [0.085, 0, 2]]), -1),
    ),
  );

const ICE_TICKS = [4.515, 5.79, 12.565, 16.595, 37.695, 51.57, 69.135] as const;

export const iceTicks = (): Stereo[] =>
  once("ice-ticks", () =>
    ICE_TICKS.map((sec) =>
      normalize(shape(struck(highpass(cut("ice/cracks.mp3", sec - 0.0015, 0.17, 0.08), 1200, 12)), [[0, 1], [0.03, 0.8], [0.14, 0, 3]]), -1),
    ),
  );

const STONES = [1.755, 4.405, 7.51, 10.055, 13.0, 14.33] as const;

export const stones = (): Stereo[] =>
  once("stones", () =>
    STONES.map((sec) =>
      normalize(
        shape(struck(highpass(centered(cut("rock/stones.mp3", sec - 0.0015, 0.15, 0.07)), 260, 12)), [[0, 1], [0.02, 0.8], [0.11, 0, 3]]),
        -1,
      ),
    ),
  );

const finishHit = (source: Stereo, options: { driveDb: number; moves: readonly EqMove[] }): Stereo =>
  normalize(clip(eq(drive(normalize(source, -3), { shape: "tanh", gainDb: options.driveDb }), options.moves), { ceilingDb: -2, softness: 0.4 }), 0);

export const pianoStab = (): Stereo =>
  once("piano", () => {
    const low = tune(trimStart(asset("nine/piano-low.wav"), -36, 0.3), 92.2, F2);
    const high = tune(trimStart(asset("nine/piano-high.wav"), -36, 0.3), 184.7, F3);
    const damped: Point[] = [[0, 1], [0.05, 0.9], [0.26, 0, 3]];
    return finishHit(
      width(layer({ audio: normalize(shape(low, damped), -1), gainDb: -3 }, { audio: normalize(shape(high, damped), -1) }), 0.7),
      { driveDb: 6, moves: [{ kind: "lowCut", hz: 120, slope: 24 }, { kind: "bell", hz: 1400, db: 3, q: 0.8 }] },
    );
  });

export const tubaStab = (): Stereo =>
  once("tuba", () => {
    const far = tune(trimStart(asset("nine/tuba-f2.wav"), -9, 1.5), 87.8, F2);
    const near = tune(trimStart(asset("nine/tuba-f2-close.wav"), -9, 1.5), 87.8, F2);
    return finishHit(
      shape(layer({ audio: normalize(near, -1), gainDb: -2 }, { audio: normalize(far, -1) }), [[0, 1], [0.09, 0.9], [0.22, 0, 2]]),
      { driveDb: 8, moves: [{ kind: "lowCut", hz: 95, slope: 24 }, { kind: "bell", hz: 700, db: 2, q: 0.8 }] },
    );
  });

export const bellHit = (): Stereo =>
  once("bell", () => {
    const soft = tune(trimStart(asset("nine/bell-soft.wav"), -34, 0.3), 678.6, F5);
    const hard = tune(trimStart(asset("nine/bell-hard.wav"), -34, 0.3), 677.5, F5);
    return finishHit(
      shape(layer({ audio: normalize(soft, -1), gainDb: -3 }, { audio: normalize(hard, -1) }), [[0, 1], [0.06, 0.8], [0.42, 0, 3]]),
      { driveDb: 3, moves: [{ kind: "lowCut", hz: 400, slope: 24 }] },
    );
  });

export const pluckHit = (): Stereo =>
  once("pluck", () => {
    const pluck = tune(trimStart(asset("nine/pluck.wav"), -30, 0.2), 87.9, F2);
    const nail = highpass(cut("rock/stones.mp3", 14.3285, 0.05, 0.03), 1800, 12);
    return finishHit(
      shape(
        layer({ audio: normalize(pluck, -1) }, { audio: normalize(nail, -1), gainDb: -7 }),
        [[0, 1], [0.08, 0.9], [0.28, 0, 3]],
      ),
      { driveDb: 9, moves: [{ kind: "lowCut", hz: 90, slope: 24 }, { kind: "highShelf", hz: 1200, db: 7 }] },
    );
  });

export const drumHit = (): Stereo =>
  once("drum", () => {
    const skin = dive(tune(trimStart(asset("snare/timpani.wav"), -30, 0.3), 181.3, F3), 0.35, 0.02, 0.5);
    const knock = highpass(cut("rock/stones.mp3", 4.4035, 0.08, 0.05), 900, 12);
    return finishHit(
      shape(layer({ audio: normalize(skin, -1) }, { audio: normalize(knock, -1), gainDb: -8 }), [[0, 1], [0.07, 0.9], [0.3, 0, 3]]),
      { driveDb: 6, moves: [{ kind: "lowCut", hz: 130, slope: 24 }] },
    );
  });

export const boom = (): Stereo =>
  once("boom", () =>
    normalize(
      lowpass(dive(tune(trimStart(asset("boom/bass-drum-ff.wav"), -34, 1), 42.85, F1), 0.9, 0.02, 3.4), 3000, 12),
      -0.5,
    ),
  );

export const hullHit = (): Stereo =>
  once("hull", () => {
    const length = Math.round(0.75 * SR);
    const blow = stereo(length);
    const put = (audio: Stereo, gainDb: number): void => mixInto(blow, slice(audio, 0, length), 0, { gain: db(gainDb) });
    put(normalize(shape(struck(highpass(cut("ice/breaking.mp3", 25.079, 0.1, 0.05), 400, 12)), [[0, 1], [0.02, 0.7], [0.06, 0, 3]]), -1), 0);
    put(normalize(shape(struck(highpass(centered(cut("rock/stones.mp3", 4.4035, 0.1, 0.05)), 300, 12)), [[0, 1], [0.01, 0.8], [0.05, 0, 3]]), -1), -3);
    const plate = comb(blow, F3, { feedback: 0.982, dampingHz: 5200 });
    const under = comb(blow, F2, { feedback: 0.95, dampingHz: 1500 });
    const gong = shape(highpass(tune(trimStart(asset("air/gong.wav"), -30, 0.3), 1, 1.6), 900, 24), [[0, 1], [0.12, 0.5], [0.6, 0, 3]]);
    const rung = layer(
      { audio: normalize(plate, -1) },
      { audio: normalize(under, -1), gainDb: -7 },
      { audio: normalize(blow, -1), gainDb: -3 },
      { audio: normalize(gong, -1), gainDb: -14 },
    );
    return finishHit(width(shape(rung, [[0, 1], [0.06, 0.7], [0.55, 0, 3]]), 1.1), {
      driveDb: 9,
      moves: [{ kind: "lowCut", hz: 110, slope: 24 }, { kind: "bell", hz: 380, db: -2, q: 1 }, { kind: "highShelf", hz: 3000, db: 3 }],
    });
  });

export const knockHit = (): Stereo =>
  once("knock", () =>
    normalize(
      layer(
        { audio: normalize(knocks({ hz: F3, from: 0.85 })[2]!, -1) },
        { audio: normalize(shape(lowpass(hullHit(), 1800, 12), [[0, 1], [0.03, 0.5], [0.32, 0, 3]]), -1), gainDb: -9 },
      ),
      -1,
    ),
  );

export const rimHit = (): Stereo =>
  once("rim", () => {
    const rim = shape(
      highpass(tune(sum(asset("snare/rim-14-1.flac"), scale(asset("snare/rim-14-under.flac"), 0.7)), 342.3, F4), 160, 12),
      [[0, 1], [0.05, 0.9], [0.24, 0, 3]],
    );
    return normalize(clip(room(cored(normalize(rim, -1), { hz: F3, mixDb: -5, take: 1 }), 0.4, -12, 0.2), { ceilingDb: -2, softness: 0.4 }), 0);
  });

export const skinHit = (): Stereo =>
  once("skin", () => {
    const stone = struck(shape(highpass(centered(cut("rock/stones.mp3", 4.4035, 0.08, 0.05)), 700, 12), [[0, 1], [0.008, 1], [0.05, 0, 3]]));
    const mixed = layer({ audio: normalize(drumHit(), -1), gainDb: -2 }, { audio: normalize(stone, -1), gainDb: 1 });
    return normalize(clip(cored(normalize(mixed, -1), { hz: F3, mixDb: -6, take: 2 }), { ceilingDb: -3, softness: 0.4 }), 0);
  });
