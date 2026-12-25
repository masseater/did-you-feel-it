import { hz, SR, stereo, type Grid, type Note, type Stereo } from "../../../common/src/index.ts";

export type RingNote = Note & {
  split: number | ReadonlyArray<readonly [step: number, perBar: number]>;
  weights: readonly number[];
  spread: number;
  depth?: Shade;
  attackSec?: number;
  releaseSec?: number;
  slide?: { from: number; to: number; midi: number };
};

export type Shade = ReadonlyArray<readonly [step: number, value: number, bend?: number]>;

const SIZE = 4096;
const BLOCK = 32;

const TOP_HZ = 19000;

const cycle = (levels: Readonly<Record<number, number>>, below: number): Float32Array => {
  const out = new Float32Array(SIZE + 1);
  const pairs = Object.entries(levels)
    .map(([harmonic, level]) => [Number(harmonic), level] as const)
    .filter(([harmonic]) => harmonic === 1 || harmonic <= below);
  const power = Math.sqrt(pairs.reduce((total, [, level]) => total + level * level, 0));
  for (const [harmonic, level] of pairs) {
    for (let index = 0; index <= SIZE; index += 1) {
      out[index]! += (level / power) * Math.sin((2 * Math.PI * harmonic * index) / SIZE);
    }
  }
  return out;
};

const SOFT = { 1: 1, 2: 0.25, 3: 0.08, 4: 0.05 } as const;
const BRIGHT = { 1: 1, 2: 0.7, 3: 0.35, 4: 0.5, 6: 0.2, 8: 0.3, 12: 0.12, 16: 0.12 } as const;

const shapes = new Map<number, readonly [soft: Float32Array, bright: Float32Array]>();

const shapesFor = (hertz: number): readonly [soft: Float32Array, bright: Float32Array] => {
  const below = Math.min(16, Math.floor(TOP_HZ / hertz));
  const ready = shapes.get(below) ?? [cycle(SOFT, below), cycle(BRIGHT, below)];
  shapes.set(below, ready);
  return ready;
};

export const readerOf = (points: Shade): ((step: number) => number) => {
  let index = 0;
  return (step) => {
    while (index + 1 < points.length && points[index + 1]![0] <= step) index += 1;
    const from = points[index]!;
    const to = points[index + 1];
    if (to === undefined || step <= from[0]) return from[1];
    const amount = (step - from[0]) / (to[0] - from[0]);
    const bend = to[2] ?? 0;
    const shaped = bend === 0 ? amount : (Math.exp(-bend * amount) - 1) / (Math.exp(-bend) - 1);
    return from[1] + (to[1] - from[1]) * shaped;
  };
};

export const turnsAt = (split: RingNote["split"], step: number): number => {
  if (typeof split === "number") return (split * step) / 16;
  let turns = 0;
  split.forEach(([from, perBar], index) => {
    const until = split[index + 1]?.[0] ?? Number.POSITIVE_INFINITY;
    if (step > from) turns += (perBar * (Math.min(step, until) - from)) / 16;
  });
  return turns;
};

export const sharesOf = (note: RingNote): ((step: number) => readonly [middle: number, side: number]) => {
  const depth = readerOf(note.depth ?? [[0, 1]]);
  const middle = (note.weights.length - 1) / 2;
  return (step) => {
    const deep = depth(step);
    const power = Math.sqrt(note.weights.reduce((total, weight, index) => total + (index === middle ? weight : weight * deep) ** 2, 0));
    return [1 / power, deep / power];
  };
};

export const pitchAt = (note: RingNote, step: number): number => {
  if (note.slide === undefined) return note.midi;
  const { from, to, midi } = note.slide;
  const amount = Math.min(1, Math.max(0, (step - from) / Math.max(1e-6, to - from)));
  return note.midi + (midi - note.midi) * amount * amount * (3 - 2 * amount);
};

export const ring = (grid: Grid, notes: readonly RingNote[], bright: Shade): Stereo => {
  const out = stereo(grid.length);
  for (const note of notes) {
    const attack = Math.max(1, Math.round((note.attackSec ?? 0.03) * SR));
    const release = Math.max(1, Math.round((note.releaseSec ?? 0.12) * SR));
    const start = grid.sample(note.step);
    const held = grid.sample(note.step + note.len) - start;
    const end = Math.min(grid.length - start, held + release);
    if (start >= grid.length || start + held + release <= 0) continue;
    const shade = readerOf(bright);
    const [softShape, brightShape] = shapesFor(hz(Math.max(note.midi, note.slide?.midi ?? note.midi)));
    const middle = (note.weights.length - 1) / 2;
    const sharesAt = sharesOf(note);
    const partials = note.weights.map((weight, index) => {
      const place = middle === 0 ? 0 : ((index - middle) / middle) * note.spread;
      const angle = ((place + 1) * Math.PI) / 4;
      return {
        offset: index - middle,
        left: weight * Math.cos(angle) * Math.SQRT2,
        right: weight * Math.sin(angle) * Math.SQRT2,
      };
    });
    let phase = 0;
    let turns = turnsAt(note.split, grid.stepOf(start / SR));
    let frequency = hz(pitchAt(note, note.step));
    let mix = shade(note.step);
    let shares = sharesAt(note.step);
    for (let base = 0; base < end; base += BLOCK) {
      const count = Math.min(BLOCK, end - base);
      const ahead = grid.stepOf((start + base + BLOCK) / SR);
      const nextTurns = turnsAt(note.split, ahead);
      const nextFrequency = hz(pitchAt(note, ahead));
      const nextMix = shade(ahead);
      const nextShares = sharesAt(ahead);
      const turnStep = (nextTurns - turns) / BLOCK;
      const pitchStep = (nextFrequency - frequency) / BLOCK;
      const mixStep = (nextMix - mix) / BLOCK;
      for (const { offset, left, right } of partials) {
        let local = phase;
        const which = offset === 0 ? 0 : 1;
        const share = shares[which];
        const shareStep = (nextShares[which] - share) / BLOCK;
        for (let index = 0; index < count; index += 1) {
          const time = base + index;
          const turned = local + offset * (turns + turnStep * index);
          const point = (turned - Math.floor(turned)) * SIZE;
          const whole = point | 0;
          const part = point - whole;
          const soft = softShape[whole]! + (softShape[whole + 1]! - softShape[whole]!) * part;
          const hard = brightShape[whole]! + (brightShape[whole + 1]! - brightShape[whole]!) * part;
          const rise = time < attack ? time / attack : 1;
          const fall = time < held ? 1 : 1 - (time - held) / release;
          const level = rise * rise * (3 - 2 * rise) * fall * fall * note.vel;
          const value = (soft + (hard - soft) * (mix + mixStep * index)) * level * (share + shareStep * index);
          out.left[start + time]! += value * left;
          out.right[start + time]! += value * right;
          local += (frequency + pitchStep * index) / SR;
        }
      }
      for (let index = 0; index < count; index += 1) phase += (frequency + pitchStep * index) / SR;
      phase -= Math.floor(phase);
      turns = nextTurns;
      frequency = nextFrequency;
      mix = nextMix;
      shares = nextShares;
    }
  }
  return out;
};
