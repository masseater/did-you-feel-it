import { random, scale, seconds, SR, stereo, sum, toStereo, type Signal, type Stereo } from "./core.ts";
import { convolve } from "./fft.ts";
import { highpass, lowpass } from "./filter.ts";

type Audio = Float32Array | Stereo;

const DELAYS = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797, 3011, 3253, 3469, 3659, 3907, 4129, 4409, 4663] as const;
const COUNT = DELAYS.length;

export type ReverbOptions = {
  decaySec: number;
  size?: number;
  preDelayMs?: number;
  dampHz?: number;
  lowCutHz?: number;
  diffusion?: number;
  motion?: number;
  tailSec?: number;
};

export const reverb = (source: Audio, options: ReverbOptions): Stereo => {
  const input = toStereo(source);
  const length = input.left.length + seconds(options.tailSec ?? 0);
  const size = options.size ?? 1;
  const preDelay = seconds((options.preDelayMs ?? 12) / 1000);
  const damping = 1 - Math.exp((-2 * Math.PI * (options.dampHz ?? 7000)) / SR);
  const lowKeep = Math.exp((-2 * Math.PI * (options.lowCutHz ?? 160)) / SR);
  const diffusion = options.diffusion ?? 0.62;
  const motion = options.motion ?? 6;
  const lines = DELAYS.map(() => new Float32Array(16384));
  const lengths = DELAYS.map((delay) => Math.min(16000, Math.max(64, Math.round(delay * size))));
  const gains = lengths.map((delay) => 10 ** ((-3 * delay) / (options.decaySec * SR)));
  const low = new Float64Array(COUNT);
  const read = new Float64Array(COUNT);
  const rates = DELAYS.map((_, index) => (2 * Math.PI * (0.11 + index * 0.037)) / SR);
  const allpassSizes = [[142, 379, 107, 277], [151, 397, 113, 269]] as const;
  const allpass = allpassSizes.map((sizes) => sizes.map((delay) => ({ line: new Float32Array(delay), at: 0 })));
  const out = stereo(length);
  let highLeft = 0;
  let highRight = 0;
  const diffuse = (value: number, side: 0 | 1): number => {
    let signal = value;
    for (const stage of allpass[side]!) {
      const delayed = stage.line[stage.at]!;
      const write = signal + delayed * diffusion;
      signal = delayed - write * diffusion;
      stage.line[stage.at] = write;
      stage.at = stage.at + 1 === stage.line.length ? 0 : stage.at + 1;
    }
    return signal;
  };
  for (let index = 0; index < length; index += 1) {
    const at = index - preDelay;
    let left = at >= 0 && at < input.left.length ? input.left[at]! : 0;
    let right = at >= 0 && at < input.right.length ? input.right[at]! : 0;
    highLeft = left + lowKeep * (highLeft - left);
    highRight = right + lowKeep * (highRight - right);
    left = diffuse(left - highLeft, 0);
    right = diffuse(right - highRight, 1);
    let total = 0;
    for (let line = 0; line < COUNT; line += 1) {
      const wobble = motion * (1 + Math.sin(index * rates[line]! + line));
      const position = index - lengths[line]! - wobble + 65536;
      const whole = Math.floor(position);
      const part = position - whole;
      const buffer = lines[line]!;
      const older = buffer[whole & 16383]!;
      const newer = buffer[(whole + 1) & 16383]!;
      const sample = (older + (newer - older) * part) * gains[line]!;
      low[line]! += damping * (sample - low[line]!);
      if (Math.abs(low[line]!) < 1e-20) low[line] = 0;
      read[line] = low[line]!;
      total += read[line]!;
    }
    const spread = (total * 2) / COUNT;
    let outLeft = 0;
    let outRight = 0;
    for (let line = 0; line < COUNT; line += 1) {
      const feed = line % 2 === 0 ? left : right;
      lines[line]![index & 16383] = read[line]! - spread + feed * 0.35;
      const sign = (line >> 1) % 2 === 0 ? 1 : -1;
      if (line % 2 === 0) outLeft += read[line]! * sign;
      else outRight += read[line]! * sign;
    }
    out.left[index] = outLeft * 0.7;
    out.right[index] = outRight * 0.7;
  }
  return out;
};

export const impulse = (
  seed: string,
  options: { decaySec: number; dampHz?: number; attackMs?: number; early?: number; lowCutHz?: number },
): Stereo => {
  const length = seconds(options.decaySec * 1.3);
  const make = (side: string): Float32Array => {
    const source = random(seed + side);
    const dense = new Float32Array(length);
    const attack = Math.max(1, seconds((options.attackMs ?? 4) / 1000));
    for (let index = 0; index < length; index += 1) {
      const rise = Math.min(1, index / attack);
      dense[index] = (source.next() * 2 - 1) * rise * 10 ** ((-3 * index) / (options.decaySec * SR));
    }
    for (let tap = 0; tap < (options.early ?? 12); tap += 1) {
      dense[seconds(source.range(0.004, 0.075))]! += source.range(-6, 6);
    }
    const dark = lowpass(dense, options.dampHz ?? 6000, 12);
    const out = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const amount = Math.min(1, index / (length * 0.5));
      out[index] = dense[index]! * (1 - amount) * 0.6 + dark[index]! * (0.4 + amount * 0.6);
    }
    return highpass(out, options.lowCutHz ?? 150, 12);
  };
  const response = { left: make("/left"), right: make("/right") };
  let power = 0;
  for (let index = 0; index < length; index += 1) power += response.left[index]! ** 2;
  return scale(response, 1 / Math.sqrt(power));
};

export const convolveStereo = (source: Audio, response: Stereo): Stereo => {
  const input = toStereo(source);
  const cut = (audio: Float32Array): Float32Array => audio.slice(0, input.left.length);
  return { left: cut(convolve(input.left, response.left)), right: cut(convolve(input.right, response.right)) };
};

export const echo = (
  source: Audio,
  options: { sec: number; feedback: number; pingPong?: boolean; lowHz?: number; highHz?: number; drive?: number },
): Stereo => {
  const input = toStereo(source);
  const length = input.left.length;
  const delay = Math.max(1, seconds(options.sec));
  const out = stereo(length);
  const highKeep = 1 - Math.exp((-2 * Math.PI * (options.highHz ?? 5000)) / SR);
  const lowKeep = 1 - Math.exp((-2 * Math.PI * (options.lowHz ?? 250)) / SR);
  const drive = options.drive ?? 1;
  let darkLeft = 0;
  let darkRight = 0;
  let deepLeft = 0;
  let deepRight = 0;
  for (let index = 0; index < length; index += 1) {
    const before = index - delay;
    const wetLeft = before >= 0 ? input.left[before]! + out.left[before]! * options.feedback : 0;
    const wetRight = before >= 0 ? input.right[before]! + out.right[before]! * options.feedback : 0;
    darkLeft += highKeep * (wetLeft - darkLeft);
    darkRight += highKeep * (wetRight - darkRight);
    deepLeft += lowKeep * (darkLeft - deepLeft);
    deepRight += lowKeep * (darkRight - deepRight);
    const left = Math.tanh((darkLeft - deepLeft) * drive) / drive;
    const right = Math.tanh((darkRight - deepRight) * drive) / drive;
    out.left[index] = options.pingPong === true ? right : left;
    out.right[index] = options.pingPong === true ? left : right;
  }
  return out;
};

export const chorus = (
  source: Audio,
  options: { depthMs?: number; delayMs?: number; rateHz?: number; voices?: number; mix?: number } = {},
): Stereo => {
  const input = toStereo(source);
  const length = input.left.length;
  const out = stereo(length);
  const depth = ((options.depthMs ?? 3) / 1000) * SR;
  const base = ((options.delayMs ?? 9) / 1000) * SR + depth;
  const rate = options.rateHz ?? 0.35;
  const voices = options.voices ?? 3;
  const mix = options.mix ?? 0.5;
  const read = (channel: Float32Array, position: number): number => {
    const whole = Math.floor(position);
    if (whole < 0 || whole + 1 >= length) return 0;
    return channel[whole]! + (channel[whole + 1]! - channel[whole]!) * (position - whole);
  };
  for (let index = 0; index < length; index += 1) {
    let left = 0;
    let right = 0;
    for (let voice = 0; voice < voices; voice += 1) {
      const turn = 2 * Math.PI * ((rate * (1 + voice * 0.17) * index) / SR + voice / voices);
      left += read(input.left, index - base - depth * Math.sin(turn));
      right += read(input.right, index - base - depth * Math.sin(turn + Math.PI / 2));
    }
    out.left[index] = input.left[index]! * (1 - mix) + (left / Math.sqrt(voices)) * mix;
    out.right[index] = input.right[index]! * (1 - mix) + (right / Math.sqrt(voices)) * mix;
  }
  return out;
};

export const pan = (source: Stereo, position: Signal): Stereo => {
  const out = stereo(source.left.length);
  for (let index = 0; index < out.left.length; index += 1) {
    const place = typeof position === "number" ? position : position[index]!;
    const angle = ((Math.max(-1, Math.min(1, place)) + 1) * Math.PI) / 4;
    out.left[index] = source.left[index]! * Math.cos(angle) * Math.SQRT2;
    out.right[index] = source.right[index]! * Math.sin(angle) * Math.SQRT2;
  }
  return out;
};

export const haas = (source: Audio, ms: number, side: "left" | "right" = "right"): Stereo => {
  const input = toStereo(source);
  const delay = seconds(ms / 1000);
  const moved = (channel: Float32Array): Float32Array => {
    const out = new Float32Array(channel.length);
    out.set(channel.subarray(0, Math.max(0, channel.length - delay)), delay);
    return out;
  };
  return side === "right" ? { left: input.left, right: moved(input.right) } : { left: moved(input.left), right: input.right };
};

export const withReverb = (source: Audio, options: ReverbOptions & { wetDb: number }): Stereo =>
  sum(source, scale(reverb(source, options), 10 ** (options.wetDb / 20)));
