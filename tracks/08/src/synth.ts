import { clamp, db, SR, stereo, type Stereo } from "../../../common/src/index.ts";

const TAU = 2 * Math.PI;
const OS = 4;
const RATE = SR * OS;
const BLOCK = 32;

const kernel = ((): Float64Array => {
  const size = 48 * OS + 1;
  const middle = (size - 1) / 2;
  const cutoff = 0.45 / OS;
  const bessel = (value: number): number => {
    let total = 1;
    let term = 1;
    for (let index = 1; index < 40; index += 1) {
      term *= (value / (2 * index)) ** 2;
      total += term;
    }
    return total;
  };
  const out = new Float64Array(size);
  let total = 0;
  for (let index = 0; index < size; index += 1) {
    const time = index - middle;
    const ideal = time === 0 ? 2 * cutoff : Math.sin(TAU * cutoff * time) / (Math.PI * time);
    const place = (2 * index) / (size - 1) - 1;
    out[index] = ideal * (bessel(9 * Math.sqrt(1 - place * place)) / bessel(9));
    total += out[index]!;
  }
  return out.map((value) => value / total);
})();

export const decimate = (source: Float32Array | Float64Array): Float32Array => {
  const middle = (kernel.length - 1) / 2;
  const out = new Float32Array(Math.floor(source.length / OS));
  for (let index = 0; index < out.length; index += 1) {
    const center = index * OS;
    let total = kernel[middle]! * source[center]!;
    for (let tap = 1; tap <= middle; tap += 1) {
      const before = center - tap;
      const after = center + tap;
      total += kernel[middle + tap]! * ((before >= 0 ? source[before]! : 0) + (after < source.length ? source[after]! : 0));
    }
    out[index] = total;
  }
  return out;
};

export class Svf {
  first = 0;
  second = 0;
  low = 0;
  band = 0;
  high = 0;
  g = 0.1;
  k = 1;
  h = 1;
  set(frequency: number, q: number, rate = RATE): void {
    this.g = Math.tan((Math.PI * Math.min(frequency, rate * 0.45)) / rate);
    this.k = 1 / q;
    this.h = 1 / (1 + this.g * (this.g + this.k));
  }
  run(input: number): void {
    const high = (input - (this.g + this.k) * this.first - this.second) * this.h;
    const lift = this.g * high;
    const band = lift + this.first;
    this.first = band + lift;
    const push = this.g * band;
    const low = push + this.second;
    this.second = low + push;
    this.low = low;
    this.band = band;
    this.high = high;
  }
}

export type Curve = ReadonlyArray<readonly [at: number, value: number]>;

export const read = (points: Curve, at: number): number => {
  const first = points[0]!;
  if (at <= first[0]) return first[1];
  for (let index = 1; index < points.length; index += 1) {
    const next = points[index]!;
    if (at > next[0]) continue;
    const last = points[index - 1]!;
    const amount = (at - last[0]) / Math.max(1e-9, next[0] - last[0]);
    return last[1] + (next[1] - last[1]) * (amount * amount * (3 - 2 * amount));
  }
  return points[points.length - 1]![1];
};

const MOUTH = {
  u: [320, 760, 2250, 1, 0.42, 0.14],
  o: [470, 820, 2400, 1, 0.6, 0.2],
  aw: [600, 930, 2500, 1, 0.78, 0.26],
  ah: [760, 1180, 2650, 1, 0.9, 0.42],
  uh: [640, 1220, 2500, 1, 0.75, 0.36],
  ae: [690, 1720, 2550, 1, 0.8, 0.5],
  eh: [540, 1860, 2600, 1, 0.72, 0.52],
  ih: [400, 2000, 2700, 1, 0.62, 0.56],
  ee: [290, 2300, 3050, 1, 0.55, 0.6],
  ng: [260, 1250, 2300, 0.9, 0.18, 0.08],
} as const;
export type Vowel = keyof typeof MOUTH;
export type Mouth = ReadonlyArray<readonly [at: number, vowel: Vowel]>;

const mouthAt = (path: Mouth, at: number, out: Float64Array): void => {
  let last = path[0]!;
  let next = last;
  for (const point of path) {
    if (point[0] <= at) {
      last = point;
      next = point;
    } else {
      next = point;
      break;
    }
  }
  const span = next[0] - last[0];
  const linear = span <= 0 ? 0 : clamp((at - last[0]) / span, 0, 1);
  const amount = linear * linear * (3 - 2 * linear);
  const from = MOUTH[last[1]];
  const to = MOUTH[next[1]];
  for (let index = 0; index < 6; index += 1) {
    out[index] = index < 3 ? from[index]! * (to[index]! / from[index]!) ** amount : from[index]! + (to[index]! - from[index]!) * amount;
  }
};

export type Growl = {
  sec: number;
  release?: number;
  attack?: number;
  pitch: Curve;
  mouth: Mouth;
  index: Curve;
  ratio?: number;
  second?: number;
  body?: number;
  bite?: number;
  drive?: number;
  sharp?: number;
  dry?: number;
  wobble?: { hz: number; depth: number; phase?: number; mouth?: number };
  chop?: { hz: number; depth: number };
  settle?: { hz: number; depth: number; mouth: number };
  open?: number;
  spread?: number;
};

const growlVoice = (spec: Growl, cents: number, phase: number): Float32Array => {
  const release = spec.release ?? 0.03;
  const attack = spec.attack ?? 0.004;
  const total = Math.round((spec.sec + release) * RATE);
  const out = new Float64Array(total);
  const ratio = spec.ratio ?? 1;
  const second = spec.second ?? 2;
  const body = spec.body ?? 0.35;
  const bite = spec.bite ?? 0.5;
  const push = spec.drive ?? 2.6;
  const sharp = spec.sharp ?? 5;
  const dry = spec.dry ?? 0.35;
  const open = spec.open ?? 9000;
  const detune = 2 ** (cents / 1200);
  const shape = new Float64Array(6);
  const one = new Svf();
  const two = new Svf();
  const three = new Svf();
  const dark = new Svf();
  const top = new Svf();
  const cut = new Svf();
  cut.set(70, 0.7);
  let carrier = phase;
  let previous = 0;
  let step = 0;
  let index = 0;
  let level = 0;
  let first = 1;
  let middle = 1;
  let last = 0.4;
  for (let place = 0; place < total; place += 1) {
    if (place % BLOCK === 0) {
      const at = place / RATE;
      const wave = spec.wobble === undefined ? 1 : 0.5 - 0.5 * Math.cos(TAU * (spec.wobble.hz * at + (spec.wobble.phase ?? 0)));
      const depth = spec.wobble?.depth ?? 0;
      const turns = (spec.settle?.hz ?? 0) * at;
      const calm = (spec.settle?.depth ?? 0) * 2 ** -turns * (0.5 - 0.5 * Math.cos(TAU * turns));
      const swing = (1 - depth + depth * wave) * (1 - calm);
      step = (440 * 2 ** ((read(spec.pitch, at) - 69) / 12) * detune) / RATE;
      index = read(spec.index, at) * swing;
      mouthAt(spec.mouth, at, shape);
      const lift = 1 - (spec.wobble?.mouth ?? 0.35) * depth * (1 - wave) - (spec.settle?.mouth ?? 0) * calm;
      one.set(shape[0]! * lift, sharp);
      two.set(shape[1]! * lift, sharp * 1.3);
      three.set(shape[2]!, sharp * 1.4);
      first = shape[3]!;
      middle = shape[4]!;
      last = shape[5]!;
      dark.set(260 + 900 * (index / 6) * swing, 0.8);
      top.set(open * (0.35 + 0.65 * swing), 0.7);
      const rise = Math.min(1, at / attack);
      const fall = at < spec.sec ? 1 : Math.max(0, 1 - (at - spec.sec) / release);
      const gate = spec.chop === undefined ? 1 : 1 - spec.chop.depth * ((at * spec.chop.hz) % 1 > 0.56 ? 1 : 0);
      level += (rise * fall * fall * gate - level) * 0.25;
    }
    carrier += step;
    if (carrier >= 65536) carrier -= 65536;
    const angle = TAU * carrier;
    const inner = Math.sin(angle * second + 0.4 * previous);
    const modulator = Math.sin(angle * ratio + bite * inner);
    const wave = Math.sin(angle + index * modulator);
    const under = Math.sin(angle * 0.5 + 0.7 * index * modulator);
    previous = wave;
    const raw = Math.tanh((wave + body * under) * push);
    dark.run(raw);
    one.run(raw);
    two.run(raw);
    three.run(raw);
    const mouth = first * one.band * one.k * 2.1 + middle * two.band * two.k * 2.3 + last * three.band * three.k * 3;
    const mixed = Math.tanh((dry * dark.low + mouth) * 1.9);
    top.run(mixed);
    cut.run(top.low);
    out[place] = cut.high * level;
  }
  return decimate(out);
};

export const growl = (spec: Growl): Stereo => {
  const center = growlVoice(spec, 0, 0);
  const amount = spec.spread ?? 0.36;
  const left = growlVoice(spec, 8, 0.31);
  const right = growlVoice(spec, -8, 0.67);
  const out = stereo(center.length);
  const lowLeft = new Svf();
  const lowRight = new Svf();
  lowLeft.set(330, 0.7, SR);
  lowRight.set(330, 0.7, SR);
  for (let index = 0; index < center.length; index += 1) {
    lowLeft.run(left[index]!);
    lowRight.run(right[index]!);
    out.left[index] = 0.8 * center[index]! + amount * lowLeft.high - amount * 0.35 * lowRight.high;
    out.right[index] = 0.8 * center[index]! + amount * lowRight.high - amount * 0.35 * lowLeft.high;
  }
  return out;
};

export type Sub = { sec: number; pitch: Curve; release?: number; attack?: number; warmth?: number };

export const subTone = (spec: Sub): Float32Array => {
  const release = spec.release ?? 0.018;
  const attack = spec.attack ?? 0.005;
  const total = Math.round((spec.sec + release) * SR);
  const out = new Float32Array(total);
  const warmth = spec.warmth ?? 0.16;
  let phase = 0;
  for (let place = 0; place < total; place += 1) {
    const at = place / SR;
    phase += (440 * 2 ** ((read(spec.pitch, at) - 69) / 12)) / SR;
    const angle = TAU * phase;
    const rise = at < attack ? 0.5 - 0.5 * Math.cos((Math.PI * at) / attack) : 1;
    const fall = at < spec.sec ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (at - spec.sec)) / release);
    out[place] = (Math.sin(angle) + warmth * Math.sin(2 * angle + 0.4) + warmth * 0.45 * Math.sin(3 * angle)) * rise * fall;
  }
  return out;
};

export const level = (audio: Stereo, targetDb: number, windowSec = 0.2): Stereo => {
  const size = Math.max(1, Math.min(audio.left.length, Math.round(windowSec * SR)));
  let best = 0;
  let run = 0;
  for (let index = 0; index < audio.left.length; index += 1) {
    run += audio.left[index]! ** 2 + audio.right[index]! ** 2;
    if (index >= size) run -= audio.left[index - size]! ** 2 + audio.right[index - size]! ** 2;
    if (run > best) best = run;
  }
  const gain = db(targetDb) / Math.sqrt(best / (2 * size) + 1e-12);
  for (let index = 0; index < audio.left.length; index += 1) {
    audio.left[index]! *= gain;
    audio.right[index]! *= gain;
  }
  return audio;
};
