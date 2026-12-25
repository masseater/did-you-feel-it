import {
  adsr,
  bend,
  clip,
  convolveStereo,
  crush,
  curve,
  drive,
  eq,
  fade,
  highpass,
  hz,
  ladder,
  layer,
  lfo,
  lowpass,
  normalize,
  oscillate,
  phaser,
  scale,
  seconds,
  settle,
  sine,
  slice,
  stereo,
  sum,
  tableFrom,
  toMono,
  toStereo,
  varispeed,
  type Stereo,
} from "../../../common/src/index.ts";
import { struck } from "./assets.ts";

const SLIP_TIME = 25 / 1440;
const day = (separation: number) => (phase: number): number => {
  const first = 0.26 + 0.42 * (1 - separation);
  const second = 0.26 + 0.42 * separation;
  const climb = (from: number): number => Math.max(0, Math.min(1, (phase - from) / SLIP_TIME));
  return first * climb(0) + second * climb(separation) - (first + second) * phase;
};

export const DAYS = tableFrom(day(0.38), day(0.403), day(0.427), day(0.412));

let shelfBody: Stereo | undefined;
export const throughShelf = (audio: Stereo, mix: number): Stereo => {
  shelfBody ??= (() => {
    const strike = fade(
      highpass(slice(sum(normalize(struck("shelf3")), normalize(struck("shelf6"))), 0, seconds(0.16)), 130, 24),
      0,
      0.12,
    );
    let power = 0;
    for (let index = 0; index < strike.left.length; index += 1) power += strike.left[index]! ** 2 + strike.right[index]! ** 2;
    return scale(strike, 1 / Math.sqrt(power / 2));
  })();
  return sum(scale(audio, 1 - mix), scale(convolveStereo(audio, shelfBody), mix));
};

const teeth = (audio: Stereo, amountDb: number, topHz: number): Stereo =>
  scale(normalize(lowpass(drive(normalize(highpass(audio, 650, 24)), { shape: "fold", gainDb: 10 }), topHz, 24)), 10 ** (amountDb / 20));

export type Stuck = {
  midi: number;
  heldSec: number;
  open: number;
  close: number;
  teethDb: number;
  resonance?: number;
  drift?: number;
  heat?: number;
  iron?: number;
  wobble?: number;
};

export const stuck = (shape: Stuck): Stereo => {
  const length = seconds(shape.heldSec + 0.05);
  const base = hz(shape.midi);
  const drift = shape.drift ?? 9;
  const shake = settle(length, { depth: shape.wobble ?? 0 });
  const thrown = curve([[0, 1.5], [0.018, 1.02], [0.05, 1]], length).map((value, index) => value * 2 ** (shake[index]! / 12));
  const voice = (cents: number, phase: number, position: number): Float32Array => {
    const frequency = new Float32Array(length);
    for (let index = 0; index < length; index += 1) frequency[index] = base * 2 ** (cents / 1200) * thrown[index]!;
    return oscillate(DAYS, frequency, length, { phase, position });
  };
  const middle = voice(0, 0.02, 0.33);
  const lowLeft = voice(-drift, 0.02, 0);
  const lowRight = voice(drift, 0.02, 1);
  const highLeft = voice(1200 + drift * 0.6, 0.27, 0.66);
  const highRight = voice(1200 - drift * 0.6, 0.61, 0.5);
  const mix = stereo(length);
  for (let index = 0; index < length; index += 1) {
    const center = middle[index]! * 0.8;
    mix.left[index] = center + lowLeft[index]! * 0.75 + highLeft[index]! * 0.5;
    mix.right[index] = center + lowRight[index]! * 0.75 + highRight[index]! * 0.5;
  }
  const hot = drive(normalize(mix), { shape: "tanh", gainDb: shape.heat ?? 11 });
  const sweep = curve([[0, shape.open], [0.014, shape.open], [Math.max(0.05, shape.heldSec * 0.85), shape.close, 2.4]], length).map(
    (value, index) => value * 2 ** (shake[index]! * 0.35),
  );
  const filtered = ladder(hot, sweep, { resonance: shape.resonance ?? 0.34, drive: 1.4 });
  const rough = crush(normalize(filtered), { bits: 11, rateHz: 24000, mix: 0.5 });
  const body = normalize(throughShelf(rough, shape.iron ?? 0.32));
  const voiced = eq(sum(body, teeth(body, shape.teethDb, 7000)), [
    { kind: "lowCut", hz: 70, slope: 24 },
    { kind: "bell", hz: 250, db: -3, q: 0.9 },
    { kind: "bell", hz: 950, db: 5, q: 0.7 },
    { kind: "bell", hz: 2400, db: 3, q: 0.9 },
    { kind: "highCut", hz: 9500, slope: 12 },
  ]);
  const second = clip(drive(normalize(voiced), { shape: "tanh", gainDb: 8, bias: 0.12 }), { ceilingDb: 0 });
  const gate = adsr({ attack: 0.0015, decay: Math.max(0.03, shape.heldSec), sustain: 0.6, release: 0.012, bend: 2 }, shape.heldSec, length);
  return scale(normalize(highpass(second, 60, 24), -1), gate);
};

export const sub = (midi: number, heldSec: number, wobble = 0): Stereo => {
  const release = 0.03;
  const length = seconds(heldSec + release + 0.01);
  const shake = settle(length, { depth: wobble });
  const frequency = curve([[0, hz(midi) * 1.35], [0.014, hz(midi) * 1.01], [0.04, hz(midi)]], length).map(
    (value, index) => value * 2 ** (shake[index]! / 12),
  );
  const deep = Math.max(0, Math.min(1, (heldSec - 0.2) / 0.2));
  const [ground, octave] = hz(midi) < 40 ? [0.36 + 0.24 * deep, 0.44 - 0.08 * deep] : [0.8, 0.32];
  const above = scale(sine(bend(frequency, 12), length), octave);
  const warm = drive(sine(frequency, length).map((value, index) => value * ground + above[index]!), { shape: "tanh", gainDb: 3 });
  return toStereo(scale(warm, adsr({ attack: 0.004, decay: 0.05, sustain: 0.92, release, bend: 2 }, heldSec, length)));
};

export type Strain = { fromMidi: number; toMidi: number; heldSec: number; drift: number; open: number; teethDb: number; from?: number };

export const strain = (shape: Strain): Stereo => {
  const length = seconds(shape.heldSec + 0.03);
  const held = shape.heldSec;
  const pull = curve([[0, 0], [held * 0.12, 0], [held * 0.92, 1, -2.2], [held, 1]], length);
  const reach = shape.toMidi - shape.fromMidi;
  const frequency = (cents: number): Float32Array =>
    Float32Array.from({ length }, (_, index) => hz(shape.fromMidi + reach * pull[index]!) * 2 ** ((cents * (0.25 + 1.4 * pull[index]!)) / 1200));
  const position = curve([[0, 0], [held, 1]], length);
  const voices = [-shape.drift, 0, shape.drift].map((cents, index) =>
    oscillate(DAYS, frequency(cents), length, { phase: 0.02 + index * 0.21, position }),
  );
  const mix = stereo(length);
  for (let index = 0; index < length; index += 1) {
    mix.left[index] = voices[1]![index]! * 0.8 + voices[0]![index]!;
    mix.right[index] = voices[1]![index]! * 0.8 + voices[2]![index]!;
  }
  const opening = curve([[0, shape.from ?? 900], [held * 0.95, shape.open, -1.4]], length);
  const filtered = ladder(drive(normalize(mix), { shape: "tanh", gainDb: 11 }), opening, { resonance: 0.42, drive: 1.5 });

  const bowed = normalize(toMono(slice(struck("brakeBowA", { withinSec: 3 }), seconds(1), seconds(3.4))));
  const speed = Float32Array.from({ length }, (_, index) => hz(shape.fromMidi + 24 + reach * pull[index]!) / 1047.4);
  const rubbed = drive(varispeed(bowed, speed), { shape: "fold", gainDb: 9 });
  const swell = curve([[0, 0.1], [held * 0.95, 1, -1.2]], length);
  const joined = layer(
    { audio: normalize(filtered), gainDb: 0 },
    { audio: scale(normalize(lowpass(rubbed, 6500, 12)), swell), gainDb: -6 },
  );
  const body = normalize(throughShelf(normalize(joined), 0.3));
  const voiced = eq(sum(body, scale(teeth(body, shape.teethDb, 7500), swell)), [
    { kind: "lowCut", hz: 76, slope: 24 },
    { kind: "bell", hz: 270, db: -3, q: 0.9 },
    { kind: "bell", hz: 1200, db: 5, q: 0.7 },
    { kind: "highCut", hz: 9500, slope: 12 },
  ]);
  const second = drive(normalize(voiced), { shape: "tanh", gainDb: 8, bias: 0.1 });
  const level = curve([[0, 0], [0.006, 0.82], [held * 0.8, 1], [held - 0.004, 1], [held, 0]], length);
  return scale(normalize(highpass(second, 60, 24), -1), level);
};

export type Groan = { midi: number; heldSec: number; from: number; to: number; turn: number };

export const groan = (shape: Groan): Stereo => {
  const length = seconds(shape.heldSec + 0.02);
  const base = hz(shape.midi);
  const mix = stereo(length);
  for (const [cents, phase, side] of [[-17, 0.1, "left"], [17, 0.55, "right"], [-6, 0.3, "right"], [6, 0.8, "left"]] as const) {
    const position = lfo(0.11, length, { phase: phase + shape.turn, low: 0, high: 1 });
    const voice = oscillate(DAYS, base * 2 ** (cents / 1200), length, { phase, position });
    const target = mix[side];
    for (let index = 0; index < length; index += 1) target[index]! += voice[index]!;
  }
  const opening = curve([[0, shape.from], [shape.heldSec, shape.to]], length);
  const center = lfo(0.18, length, { phase: shape.turn, low: Math.log2(260), high: Math.log2(2400) }).map((value) => 2 ** value);
  const moving = phaser(drive(normalize(mix), { shape: "tanh", gainDb: 9 }), { center, stages: 6, feedback: 0.45, mix: 0.5 });
  const filtered = ladder(moving, opening, { resonance: 0.22, drive: 1.4 });
  const body = eq(throughShelf(normalize(filtered), 0.3), [
    { kind: "lowCut", hz: 180, slope: 24 },
    { kind: "bell", hz: 700, db: 4, q: 0.7 },
  ]);
  return fade(normalize(drive(normalize(body), { shape: "tanh", gainDb: 7, bias: 0.1 }), -1), 0.03, 0.02);
};
