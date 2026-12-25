export const SR = 48000;
export const STEPS_PER_BAR = 16;

export type Stereo = { left: Float32Array; right: Float32Array };
export type Signal = number | Float32Array;

export const stereo = (length: number): Stereo => ({
  left: new Float32Array(length),
  right: new Float32Array(length),
});

export const db = (value: number): number => 10 ** (value / 20);
export const toDb = (gain: number): number => 20 * Math.log10(Math.max(Math.abs(gain), 1e-12));
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
export const lerp = (from: number, to: number, amount: number): number => from + (to - from) * amount;
export const seconds = (value: number): number => Math.round(value * SR);

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACCIDENTAL: Record<string, number> = { "#": 1, "♯": 1, b: -1, "♭": -1 };

export const midi = (name: string): number => {
  const letter = PITCH_CLASS[name.charAt(0).toUpperCase()];
  if (letter === undefined) throw new Error("音名として読めません: " + name);
  let index = 1;
  let shift = 0;
  while (ACCIDENTAL[name.charAt(index)] !== undefined) {
    shift += ACCIDENTAL[name.charAt(index)] ?? 0;
    index += 1;
  }
  const octave = Number(name.slice(index));
  if (!Number.isInteger(octave) || name.length === index) {
    throw new Error("オクターブの数字がありません: " + name);
  }
  return letter + shift + (octave + 1) * 12;
};

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export const noteName = (value: number): string => {
  const rounded = Math.round(value);
  const letter = NAMES[((rounded % 12) + 12) % 12] ?? "";
  return letter + String(Math.floor(rounded / 12) - 1);
};

export type Random = {
  next: () => number;
  range: (low: number, high: number) => number;
  int: (low: number, high: number) => number;
  pick: <T>(items: readonly T[]) => T;
  gauss: () => number;
};

export const random = (seed: string): Random => {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (low, high) => low + (high - low) * next(),
    int: (low, high) => Math.floor(low + (high - low + 1) * next()),
    pick: (items) => {
      const item = items[Math.floor(next() * items.length)];
      if (item === undefined) throw new Error("空の配列からは選べません");
      return item;
    },
    gauss: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
  };
};

export const mapStereo = (
  buffer: Stereo,
  change: (channel: Float32Array, side: 0 | 1) => Float32Array,
): Stereo => ({
  left: change(buffer.left, 0),
  right: change(buffer.right, 1),
});

export const toStereo = (source: Float32Array | Stereo): Stereo =>
  source instanceof Float32Array ? { left: source, right: source.slice() } : source;

export const toMono = (source: Float32Array | Stereo): Float32Array => {
  if (source instanceof Float32Array) return source;
  const mono = new Float32Array(source.left.length);
  for (let index = 0; index < mono.length; index += 1) {
    mono[index] = 0.5 * (source.left[index]! + source.right[index]!);
  }
  return mono;
};

export const lengthOf = (source: Float32Array | Stereo): number =>
  source instanceof Float32Array ? source.length : source.left.length;

export const mixInto = (
  target: Stereo,
  source: Float32Array | Stereo,
  at: number,
  options: { gain?: number; pan?: number } = {},
): void => {
  const gain = options.gain ?? 1;
  const angle = ((clamp(options.pan ?? 0, -1, 1) + 1) * Math.PI) / 4;
  const leftGain = gain * Math.cos(angle) * Math.SQRT2;
  const rightGain = gain * Math.sin(angle) * Math.SQRT2;
  const { left, right } = source instanceof Float32Array ? { left: source, right: source } : source;
  const start = Math.round(at);
  const from = Math.max(0, -start);
  const to = Math.min(left.length, target.left.length - start);
  const outLeft = target.left;
  const outRight = target.right;
  for (let index = from; index < to; index += 1) {
    outLeft[start + index]! += left[index]! * leftGain;
    outRight[start + index]! += right[index]! * rightGain;
  }
};

export const scale = <T extends Float32Array | Stereo>(source: T, gain: Signal): T => {
  const apply = (channel: Float32Array): Float32Array => {
    const out = new Float32Array(channel.length);
    if (typeof gain === "number") {
      for (let index = 0; index < out.length; index += 1) out[index] = channel[index]! * gain;
    } else {
      for (let index = 0; index < out.length; index += 1) out[index] = channel[index]! * (gain[index] ?? 0);
    }
    return out;
  };
  return (source instanceof Float32Array ? apply(source) : mapStereo(source, apply)) as T;
};

export const sum = (...sources: ReadonlyArray<Float32Array | Stereo>): Stereo => {
  const out = stereo(Math.max(0, ...sources.map(lengthOf)));
  for (const source of sources) mixInto(out, source, 0);
  return out;
};

export const slice = <T extends Float32Array | Stereo>(source: T, from: number, to?: number): T =>
  (source instanceof Float32Array
    ? source.slice(from, to)
    : { left: source.left.slice(from, to), right: source.right.slice(from, to) }) as T;

export const reverse = <T extends Float32Array | Stereo>(source: T): T =>
  (source instanceof Float32Array
    ? source.slice().reverse()
    : { left: source.left.slice().reverse(), right: source.right.slice().reverse() }) as T;

export const fade = <T extends Float32Array | Stereo>(source: T, fadeInSec: number, fadeOutSec: number): T => {
  const apply = (channel: Float32Array): Float32Array => {
    const out = channel.slice();
    const rise = Math.min(out.length, Math.round(fadeInSec * SR));
    const fall = Math.min(out.length, Math.round(fadeOutSec * SR));
    for (let index = 0; index < rise; index += 1) {
      out[index]! *= Math.sin((index / rise) * (Math.PI / 2)) ** 2;
    }
    for (let index = 0; index < fall; index += 1) {
      out[out.length - 1 - index]! *= Math.sin((index / fall) * (Math.PI / 2)) ** 2;
    }
    return out;
  };
  return (source instanceof Float32Array ? apply(source) : mapStereo(source, apply)) as T;
};

export const peakOf = (source: Float32Array | Stereo): number => {
  const channels = source instanceof Float32Array ? [source] : [source.left, source.right];
  let peak = 0;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const level = Math.abs(channel[index]!);
      if (level > peak) peak = level;
    }
  }
  return peak;
};

export const normalize = <T extends Float32Array | Stereo>(source: T, peakDb = 0): T => {
  const peak = peakOf(source);
  return peak > 0 ? scale(source, db(peakDb) / peak) : source;
};

export const width = (buffer: Stereo, amount: number): Stereo => {
  const out = stereo(buffer.left.length);
  for (let index = 0; index < out.left.length; index += 1) {
    const middle = 0.5 * (buffer.left[index]! + buffer.right[index]!);
    const side = 0.5 * (buffer.left[index]! - buffer.right[index]!) * amount;
    out.left[index] = middle + side;
    out.right[index] = middle - side;
  }
  return out;
};
