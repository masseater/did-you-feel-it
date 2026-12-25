import {
  clip,
  compress,
  curve,
  db,
  drive,
  eq,
  fade,
  haas,
  highpass,
  layer,
  normalize,
  pitched,
  reverb,
  sample,
  scale,
  seconds,
  slice,
  SR,
  stereo,
  toMono,
  transient,
  trimStart,
  width,
  varispeed,
  type Stereo,
} from "../../../common/src/index.ts";
import { SAMPLES } from "./plan.ts";

const load = (name: string, thresholdDb = -34): Stereo => normalize(trimStart(sample(SAMPLES + name), thresholdDb, 0.25), 0);

const short = (audio: Stereo, holdSec: number, fallSec: number): Stereo => {
  const cut = slice(audio, 0, Math.min(audio.left.length, seconds(holdSec + fallSec)));
  return fade(cut, 0, Math.min(fallSec, cut.left.length / SR));
};

const centered = (audio: Stereo): Stereo => {
  const mono = toMono(audio);
  return { left: mono, right: mono.slice() };
};

const sinking = (audio: Stereo): Stereo =>
  varispeed(audio, curve([[0, 1.12], [0.012, 1.03], [0.055, 0.98], [0.095, 0.87], [0.135, 0.76], [0.17, 0.67]], audio.left.length));

export const buildKick = (): Stereo => {
  const deep = short(sinking(pitched(load("kick/808.wav", -40), 10.3)), 0.12, 0.05);
  const falling = curve([[0, 1], [0.03, 1], [0.07, 0.84], [0.11, 0.55], [0.17, 0]], deep.left.length);
  const low = scale(centered(deep), falling);
  const knock = centered(highpass(short(pitched(load("kick/909.wav", -40), 0.9), 0.012, 0.04), 150, 12));
  const wood = centered(highpass(short(load("kick/acoustic.flac", -30), 0.015, 0.05), 200, 12));
  const body = layer({ audio: normalize(low, 0) }, { audio: normalize(knock, 0), gainDb: -10 }, { audio: normalize(wood, 0), gainDb: -10 });
  const driven = drive(normalize(body, -1), { shape: "tanh", gainDb: 5, bias: 0.08, trimDb: -1 });
  const click = drive(normalize(centered(highpass(short(load("hat/909.wav", -20), 0.002, 0.012), 2200, 12)), 0), { shape: "tanh", gainDb: 12 });
  const skin = centered(highpass(short(load("hit/frame-drum.wav", -26), 0.01, 0.05), 900, 12));
  const beater = centered(highpass(short(load("kick/acoustic.flac", -30), 0.006, 0.035), 1400, 12));
  const top = transient(
    layer({ audio: normalize(click, 0) }, { audio: normalize(skin, 0), gainDb: -1 }, { audio: normalize(beater, 0), gainDb: -2 }),
    { attackDb: 5 },
  );
  const mix = layer({ audio: normalize(driven, 0), gainDb: -2 }, { audio: normalize(top, 0), gainDb: 4.5 });
  return normalize(clip(mix, { ceilingDb: -1.5, softness: 0.25 }), 0);
};

const riseAt = (audio: Stereo): number => {
  const mono = toMono(audio);
  const hop = 12;
  const energy = Array.from({ length: 80 }, (_, cell) => {
    let total = 0;
    for (let index = 0; index < hop * 4; index += 1) total += (mono[cell * hop + index] ?? 0) ** 2;
    return Math.sqrt(total);
  });
  const rises = energy.map((value, cell) => value - (energy[cell - 4] ?? 0));
  return rises.indexOf(Math.max(...rises)) * hop;
};

export const together = (takes: readonly Stereo[]): Stereo[] => {
  const rises = takes.map(riseAt);
  const first = Math.min(...rises);
  return takes.map((take, index) => fade(slice(take, rises[index]! - first, take.left.length), 0.0003, 0));
};

const diffused = (input: Float32Array, sizes: readonly number[], amount: number): Float32Array =>
  sizes.reduce((signal, size) => {
    const line = new Float32Array(size);
    const out = new Float32Array(signal.length);
    let place = 0;
    for (let index = 0; index < signal.length; index += 1) {
      const delayed = line[place]!;
      const write = signal[index]! + delayed * amount;
      out[index] = delayed - write * amount;
      line[place] = write;
      place = place + 1 === size ? 0 : place + 1;
    }
    return out;
  }, input);

export const opened = (audio: Stereo, gainDb: number, fromHz = 2800): Stereo => {
  const side = scale(diffused(highpass(toMono(audio), fromHz, 12), [61, 113, 197, 331], 0.6), db(gainDb));
  return { left: audio.left.map((value, index) => value + side[index]!), right: audio.right.map((value, index) => value - side[index]!) };
};

export const buildSnare = (take: 1 | 2 | 3): Stereo => {
  const body = centered(short(pitched(load("snare/center-" + String(take) + ".flac"), 0.34), 0.05, 0.13));
  const close = short(pitched(load("snare/close-" + String(take) + ".flac"), 0.34), 0.02, 0.12);
  const machine = centered(short(pitched(load("snare/909.wav"), -1.72), 0.07, 0.09));
  const crack = centered(short(pitched(load("snare/dolf.flac"), -0.95), 0.045, 0.12));
  const clap = short(load(take === 2 ? "snare/clap-1.wav" : "snare/clap-3.wav", -18), 0.05, 0.09);
  const dry = layer(
    { audio: transient(eq(body, [{ kind: "lowCut", hz: 130 }, { kind: "bell", hz: 186, db: 4, q: 1.4 }, { kind: "bell", hz: 640, db: 4, q: 0.8 }]), { attackDb: 4 }), gainDb: -1.5 },
    { audio: haas(highpass(close, 420, 12), 0.35), gainDb: -4 },
    { audio: machine, gainDb: -5 },
    { audio: eq(crack, [{ kind: "bell", hz: 900, db: 5, q: 0.7 }, { kind: "bell", hz: 5200, db: 2, q: 0.8 }]), gainDb: -4 },
    { audio: width(haas(highpass(clap, 850, 12), 0.6, "left"), 1.4), gainDb: -10 },
  );
  const room = short(highpass(reverb(highpass(dry, 260, 12), { decaySec: 0.42, size: 0.45, preDelayMs: 4, dampHz: 9000, tailSec: 0.3 }), 300, 12), 0.09, 0.14);
  const mix = layer({ audio: dry }, { audio: room, gainDb: -13 });
  const bright = eq(normalize(mix, -1), [
    { kind: "bell", hz: 200, db: -1.5, q: 1 },
    { kind: "bell", hz: 950, db: 2.5, q: 0.7 },
    { kind: "highShelf", hz: 1700, db: 5 },
    { kind: "highShelf", hz: 8500, db: 3 },
  ]);
  const driven = drive(normalize(bright, -1), { shape: "tanh", gainDb: 5, trimDb: -1 });
  const glued = compress(driven, { thresholdDb: -14, ratio: 2.2, attackMs: 6, releaseMs: 70, makeupDb: 2 });
  return normalize(clip(glued, { ceilingDb: -3, softness: 0.3 }), 0);
};

export const buildGhosts = (): Stereo[] =>
  [1, 2, 3, 4].map((take) =>
    normalize(eq(short(pitched(load("ghost/" + String(take) + ".flac"), 0.34), 0.03, 0.09), [{ kind: "lowCut", hz: 170 }, { kind: "highShelf", hz: 5000, db: 3 }]), 0),
  );

export const buildHats = (): Stereo[] =>
  [1, 2, 3].map((take) => {
    const real = short(load("hat/closed-" + String(take) + ".flac", -22), 0.018, 0.06);
    const machine = centered(short(load("hat/909.wav", -20), 0.012, 0.026));
    const mix = layer({ audio: highpass(real, 3400, 24), gainDb: 0 }, { audio: highpass(machine, 6500, 24), gainDb: -5 });
    return normalize(eq(mix, [{ kind: "bell", hz: 8200, db: 1.5, q: 0.7 }]), 0);
  });

export const buildOpenHat = (): Stereo => {
  const machine = short(load("hat/open-909.wav", -22), 0.09, 0.1);
  const real = short(load("hat/open.flac", -22), 0.06, 0.13);
  return normalize(highpass(layer({ audio: machine }, { audio: haas(real, 0.4), gainDb: -4 }), 3000, 24), 0);
};

export const buildRide = (): Stereo[] =>
  [1, 2].map((take) => {
    const machine = short(load("ride/909.wav", -24), 0.05, 0.3);
    const bow = short(load("ride/bow-" + String(take) + ".flac", -24), 0.05, 0.4);
    const bell = short(load("ride/bell.flac", -24), 0.03, 0.25);
    return normalize(highpass(layer({ audio: machine }, { audio: bow, gainDb: -3 }, { audio: bell, gainDb: -10 }), 2600, 24), 0);
  });

export const buildCrash = (take: 1 | 2): Stereo => {
  const machine = short(load("crash/909.wav", -24), 0.3, 0.8);
  const real = short(transient(load("crash/" + String(take) + ".flac", -30), { attackDb: 5 }), 0.6, 2.4);
  return normalize(highpass(layer({ audio: machine, gainDb: -2 }, { audio: width(real, 1.3), gainDb: 0 }), 1100, 24), 0);
};

export const AMEN_BARS = 4;

export const buildBreak = (stepSec: number): { slices: Stereo[]; peaks: number[] } => {
  const source = sample(SAMPLES + "break/amen.flac");
  const speed = source.left.length / SR / (AMEN_BARS * 16 * stepSec);
  const fast = pitched(source, 12 * Math.log2(speed));
  const toned = compress(
    transient(eq(fast, [{ kind: "lowCut", hz: 230, slope: 24 }, { kind: "bell", hz: 420, db: -3, q: 1 }, { kind: "highShelf", hz: 6000, db: 4 }]), { attackDb: 5, sustainDb: -4 }),
    { thresholdDb: -20, ratio: 4, attackMs: 4, releaseMs: 60, makeupDb: 6 },
  );
  const audio = normalize(drive(toned, { shape: "tanh", gainDb: 4 }), 0);
  const mono = toMono(audio);
  const step = stepSec * SR;
  const reach = Math.round(0.034 * SR);
  const starts = Array.from({ length: AMEN_BARS * 16 }, (_, index) => {
    const center = Math.round(index * step);
    let best = center;
    let rise = 0;
    for (let at = Math.max(0, center - reach); at < center + reach; at += 24) {
      let before = 1e-9;
      let after = 1e-9;
      for (let offset = 0; offset < 144; offset += 1) {
        before += (mono[at - 1 - offset] ?? 0) ** 2;
        after += (mono[at + offset] ?? 0) ** 2;
      }
      const change = Math.sqrt(after) - Math.sqrt(before);
      if (change > rise) {
        rise = change;
        best = at;
      }
    }
    return rise > 0.6 ? best : center;
  });
  const slices = starts.map((start, index) => {
    const end = starts[index + 1] ?? audio.left.length;
    const length = Math.min(end - start, Math.round(step * 1.25));
    const piece = stereo(length);
    piece.left.set(audio.left.subarray(Math.max(0, start - 12), Math.max(0, start - 12) + length));
    piece.right.set(audio.right.subarray(Math.max(0, start - 12), Math.max(0, start - 12) + length));
    return fade(piece, 0.0002, 0.006);
  });
  const peaks = slices.map((piece) => piece.left.reduce((high, value) => Math.max(high, Math.abs(value)), 0));
  return { slices, peaks };
};

export const level = (audio: Stereo, gainDb: number): Stereo => scale(audio, db(gainDb));
