import { clamp, mapStereo, SR, type Signal, type Stereo } from "./core.ts";

type Audio = Float32Array | Stereo;

export const each = <T extends Audio>(source: T, change: (channel: Float32Array, side: 0 | 1) => Float32Array): T =>
  (source instanceof Float32Array ? change(source, 0) : mapStereo(source, change)) as T;

export type FilterKind = "low" | "high" | "band" | "notch" | "peak" | "all";

const CONTROL = 16;

const warp = (frequency: number): number => Math.tan((Math.PI * clamp(frequency, 8, SR * 0.49)) / SR);

const svfChannel = (input: Float32Array, kind: FilterKind, cutoff: Signal, q: Signal): Float32Array => {
  const out = new Float32Array(input.length);
  let first = 0;
  let second = 0;
  let gain = warp(typeof cutoff === "number" ? cutoff : (cutoff[0] ?? 1000));
  let damping = 1 / (typeof q === "number" ? q : (q[0] ?? 0.7071));
  let gainStep = 0;
  let dampingStep = 0;
  const moving = typeof cutoff !== "number" || typeof q !== "number";
  for (let index = 0; index < input.length; index += 1) {
    if (moving && index % CONTROL === 0) {
      const ahead = Math.min(input.length - 1, index + CONTROL);
      const nextGain = typeof cutoff === "number" ? gain : warp(cutoff[ahead]!);
      const nextDamping = typeof q === "number" ? damping : 1 / Math.max(0.05, q[ahead]!);
      gainStep = (nextGain - gain) / CONTROL;
      dampingStep = (nextDamping - damping) / CONTROL;
    }
    gain += gainStep;
    damping += dampingStep;
    const a1 = 1 / (1 + gain * (gain + damping));
    const a2 = gain * a1;
    const a3 = gain * a2;
    const x = input[index]!;
    const v3 = x - second;
    const v1 = a1 * first + a2 * v3;
    const v2 = second + a2 * first + a3 * v3;
    first = 2 * v1 - first;
    second = 2 * v2 - second;
    if (Math.abs(first) < 1e-20) first = 0;
    if (Math.abs(second) < 1e-20) second = 0;
    if (kind === "low") out[index] = v2;
    else if (kind === "high") out[index] = x - damping * v1 - v2;
    else if (kind === "band") out[index] = damping * v1;
    else if (kind === "notch") out[index] = x - damping * v1;
    else if (kind === "peak") out[index] = v2 - (x - damping * v1 - v2);
    else out[index] = x - 2 * damping * v1;
  }
  return out;
};

export const svf = <T extends Audio>(source: T, kind: FilterKind, cutoff: Signal, q: Signal = Math.SQRT1_2): T =>
  each(source, (channel) => svfChannel(channel, kind, cutoff, q));

const STAGE_Q: Record<number, readonly number[]> = {
  12: [0.7071],
  24: [0.5412, 1.3066],
  36: [0.5176, 0.7071, 1.9319],
  48: [0.5098, 0.6013, 0.9, 2.5629],
};

const cascade = <T extends Audio>(source: T, kind: "low" | "high", cutoff: Signal, slope: 12 | 24 | 36 | 48): T =>
  (STAGE_Q[slope] ?? [0.7071]).reduce((audio, q) => svf(audio, kind, cutoff, q), source);

export const lowpass = <T extends Audio>(source: T, cutoff: Signal, slope: 12 | 24 | 36 | 48 = 12): T =>
  cascade(source, "low", cutoff, slope);

export const highpass = <T extends Audio>(source: T, cutoff: Signal, slope: 12 | 24 | 36 | 48 = 12): T =>
  cascade(source, "high", cutoff, slope);

const shelfOrBell = (
  input: Float32Array,
  kind: "bell" | "lowShelf" | "highShelf",
  frequency: number,
  gainDb: number,
  q: number,
): Float32Array => {
  const amplitude = 10 ** (gainDb / 40);
  const base = warp(frequency);
  const gain =
    kind === "bell" ? base : kind === "lowShelf" ? base / Math.sqrt(amplitude) : base * Math.sqrt(amplitude);
  const damping = kind === "bell" ? 1 / (q * amplitude) : 1 / q;
  const m0 = kind === "highShelf" ? amplitude * amplitude : 1;
  const m1 =
    kind === "bell"
      ? damping * (amplitude * amplitude - 1)
      : kind === "lowShelf"
        ? damping * (amplitude - 1)
        : damping * (1 - amplitude) * amplitude;
  const m2 = kind === "bell" ? 0 : kind === "lowShelf" ? amplitude * amplitude - 1 : 1 - amplitude * amplitude;
  const a1 = 1 / (1 + gain * (gain + damping));
  const a2 = gain * a1;
  const a3 = gain * a2;
  const out = new Float32Array(input.length);
  let first = 0;
  let second = 0;
  for (let index = 0; index < input.length; index += 1) {
    const x = input[index]!;
    const v3 = x - second;
    const v1 = a1 * first + a2 * v3;
    const v2 = second + a2 * first + a3 * v3;
    first = 2 * v1 - first;
    second = 2 * v2 - second;
    if (Math.abs(first) < 1e-20) first = 0;
    if (Math.abs(second) < 1e-20) second = 0;
    out[index] = m0 * x + m1 * v1 + m2 * v2;
  }
  return out;
};

export type EqMove =
  | { kind: "bell" | "lowShelf" | "highShelf"; hz: number; db: number; q?: number }
  | { kind: "lowCut"; hz: number; slope?: 12 | 24 | 36 | 48 }
  | { kind: "highCut"; hz: number; slope?: 12 | 24 | 36 | 48 };

export const eq = <T extends Audio>(source: T, moves: readonly EqMove[]): T =>
  moves.reduce((audio, move) => {
    if (move.kind === "lowCut") return highpass(audio, move.hz, move.slope ?? 12);
    if (move.kind === "highCut") return lowpass(audio, move.hz, move.slope ?? 12);
    const { kind, hz, db } = move;
    if (!["bell", "lowShelf", "highShelf"].includes(kind)) {
      throw new Error("eq の kind は bell、lowShelf、highShelf、lowCut、highCut のどれかにする: " + String(kind));
    }
    return each(audio, (channel) => shelfOrBell(channel, kind, hz, db, move.q ?? (kind === "bell" ? 1 : 0.7071)));
  }, source);

export const onePole = <T extends Audio>(source: T, cutoffHz: number): T =>
  each(source, (channel) => {
    const out = new Float32Array(channel.length);
    const amount = 1 - Math.exp((-2 * Math.PI * cutoffHz) / SR);
    let state = 0;
    for (let index = 0; index < out.length; index += 1) {
      state += amount * (channel[index]! - state);
      if (Math.abs(state) < 1e-20) state = 0;
      out[index] = state;
    }
    return out;
  });

const softTanh = (value: number): number => {
  if (value > 3) return 1;
  if (value < -3) return -1;
  const square = value * value;
  return (value * (27 + square)) / (27 + 9 * square);
};

export const ladder = <T extends Audio>(
  source: T,
  cutoff: Signal,
  options: { resonance?: Signal; drive?: number; slope?: 12 | 24 } = {},
): T =>
  each(source, (channel) => {
    const resonance = options.resonance ?? 0;
    const drive = options.drive ?? 1;
    const out = new Float32Array(channel.length);
    const state = new Float64Array(4);
    let held = 0;
    let gain = 0;
    for (let index = 0; index < channel.length; index += 1) {
      if (index % 8 === 0) {
        const frequency = typeof cutoff === "number" ? cutoff : cutoff[index]!;
        gain = Math.tan((Math.PI * clamp(frequency, 8, SR * 0.45)) / (SR * 2));
      }
      const feedback = 4 * (typeof resonance === "number" ? resonance : resonance[index]!);
      const pole = gain / (1 + gain);
      const x = channel[index]! * drive;
      let sample = 0;
      for (let pass = 0; pass < 2; pass += 1) {
        const target = pass === 0 ? 0.5 * (held + x) : x;
        const g2 = pole * pole;
        const g4 = g2 * g2;
        const sigma =
          (g2 * pole * state[0]! + g2 * state[1]! + pole * state[2]! + state[3]!) * (1 - pole);
        const estimate = (g4 * target + sigma) / (1 + feedback * g4);
        let node = softTanh(target - feedback * estimate);
        for (let stage = 0; stage < 4; stage += 1) {
          const move = (node - state[stage]!) * pole;
          const low = move + state[stage]!;
          state[stage] = low + move;
          node = low;
          if (stage === 1 && options.slope === 12) sample = low;
        }
        if (options.slope !== 12) sample = node;
      }
      held = x;
      out[index] = sample;
    }
    return out;
  });

export const disperse = <T extends Audio>(source: T, frequency: number, q: number, stages: number): T => {
  let audio = source;
  for (let stage = 0; stage < stages; stage += 1) audio = svf(audio, "all", frequency, q);
  return audio;
};

export const comb = <T extends Audio>(
  source: T,
  frequency: Signal,
  options: { feedback: number; dampingHz?: number; mix?: number },
): T =>
  each(source, (channel) => {
    const size = 8192;
    const line = new Float32Array(size);
    const out = new Float32Array(channel.length);
    const damping = 1 - Math.exp((-2 * Math.PI * (options.dampingHz ?? 12000)) / SR);
    const mix = options.mix ?? 1;
    let low = 0;
    for (let index = 0; index < channel.length; index += 1) {
      const pitch = typeof frequency === "number" ? frequency : frequency[index]!;
      const delay = clamp(SR / pitch, 2, size - 4);
      const position = index - delay + size * 4;
      const whole = Math.floor(position);
      const part = position - whole;
      const older = line[whole & (size - 1)]!;
      const newer = line[(whole + 1) & (size - 1)]!;
      low += damping * (older + (newer - older) * part - low);
      if (Math.abs(low) < 1e-20) low = 0;
      const value = channel[index]! + low * options.feedback;
      line[index & (size - 1)] = value;
      out[index] = channel[index]! * (1 - mix) + value * mix;
    }
    return out;
  });

export const phaser = <T extends Audio>(
  source: T,
  options: { center: Signal; stages?: number; feedback?: number; mix?: number; q?: number },
): T =>
  each(source, (channel) => {
    const stages = options.stages ?? 6;
    const feedback = options.feedback ?? 0.4;
    const mix = options.mix ?? 0.5;
    const state = new Float64Array(stages);
    const out = new Float32Array(channel.length);
    let last = 0;
    let coefficient = 0;
    for (let index = 0; index < channel.length; index += 1) {
      if (index % 8 === 0) {
        const center = typeof options.center === "number" ? options.center : options.center[index]!;
        const gain = warp(center);
        coefficient = (gain - 1) / (gain + 1);
      }
      let value = channel[index]! + last * feedback;
      for (let stage = 0; stage < stages; stage += 1) {
        const output = coefficient * value + state[stage]!;
        state[stage] = value - coefficient * output;
        value = output;
      }
      last = value;
      out[index] = channel[index]! * (1 - mix) + value * mix;
    }
    return out;
  });

const VOWELS: Record<string, ReadonlyArray<readonly [number, number, number]>> = {
  a: [[730, 1, 9], [1090, 0.5, 10], [2440, 0.2, 12], [3400, 0.1, 14]],
  e: [[530, 1, 9], [1840, 0.4, 12], [2480, 0.25, 14], [3500, 0.12, 14]],
  i: [[270, 1, 7], [2290, 0.3, 14], [3010, 0.25, 16], [3700, 0.12, 16]],
  o: [[570, 1, 8], [840, 0.55, 9], [2410, 0.1, 12], [3300, 0.06, 14]],
  u: [[300, 1, 7], [870, 0.35, 9], [2240, 0.07, 12], [3200, 0.04, 14]],
};

export const vowel = <T extends Audio>(source: T, from: string, to: string, morph: Signal, sharpness = 1): T => {
  const start = VOWELS[from];
  const end = VOWELS[to];
  if (start === undefined || end === undefined) throw new Error("母音は a e i o u から選びます");
  return each(source, (channel) => {
    const out = new Float32Array(channel.length);
    start.forEach(([startHz, startGain, startQ], index) => {
      const [endHz, endGain] = end[index] ?? [startHz, startGain, startQ];
      const amount = (position: number): number => (typeof morph === "number" ? morph : morph[position]!);
      const cutoff = new Float32Array(channel.length);
      for (let position = 0; position < cutoff.length; position += CONTROL) {
        const value = startHz * (endHz / startHz) ** amount(position);
        cutoff.fill(value, position, position + CONTROL);
      }
      const band = svfChannel(channel, "band", cutoff, startQ * sharpness);
      for (let position = 0; position < out.length; position += 1) {
        out[position]! += band[position]! * (startGain + (endGain - startGain) * amount(position));
      }
    });
    return out;
  });
};
