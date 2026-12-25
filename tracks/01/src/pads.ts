import {
  clamp,
  db,
  highpass,
  lowpass,
  mixInto,
  random,
  scale,
  SR,
  stereo,
  sum,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { BEAT_HZ } from "./low.ts";
import { blow, longClarinet, zeroOf } from "./reed.ts";
import type { PadVoice } from "./tunes.ts";
import { barSample, tuned } from "./theory.ts";

export type PadOptions = {
  seed: string;
  level: 1 | 2 | 3;
  rate: (bar: number) => number;
  inverted: (bar: number) => boolean;
  attackSec: (bar: number) => number;
  releaseSec: number;
  octave?: number;
  spread: number;
  weight?: (voice: PadVoice) => number;
};

const MOVE_SEC = 0.16;

export const reedPad = (grid: Grid, voices: readonly PadVoice[], options: PadOptions): Stereo => {
  const out = stereo(grid.length);
  const chance = random("pad/" + options.seed);
  const cache = new Map<string, Stereo>();
  for (const voice of voices) {
    const bar = voice.step / 16;
    const start = grid.sample(voice.step);
    const heldLength = grid.sample(voice.step + voice.len + 0.5) - start;
    const length = heldLength + Math.round(options.releaseSec * SR);
    const attack = options.attackSec(bar);
    const rate = options.rate(bar);
    const inverted = options.inverted(bar);
    const midi = voice.midi + 12 * (options.octave ?? 0);
    const turn = voice.moved === undefined ? undefined : grid.sample(voice.moved.step) - start;
    const key = [midi, voice.moved?.midi ?? "-", turn ?? "-", heldLength, rate, inverted, attack].join("/");
    let audio = cache.get(key);
    if (audio === undefined) {
      const reed = longClarinet(midi, options.level);
      const root = tuned(midi);
      const zero = zeroOf(reed);
      const half = inverted ? Math.round(SR / reed.hz / 2) : 0;
      const move = new Float32Array(length).fill(1);
      if (turn !== undefined) {
        const ratio = 2 ** ((voice.moved!.midi - voice.midi) / 12);
        for (let index = turn; index < length; index += 1) {
          const amount = clamp((index - turn) / (MOVE_SEC * SR), 0, 1);
          move[index] = ratio ** (amount * amount * (3 - 2 * amount));
        }
      }
      const make = (frequency: number, begin: number): Stereo => blow(reed, { frequency: scale(move, frequency), length, start: begin });
      const gap = rate * BEAT_HZ;
      const side = chance.next() < 0.5 ? -1 : 1;
      const first = sum(make(root - gap / 2, zero), make(root + gap / 2, zero + half));
      const second = sum(make((root - gap / 2) * 1.0023, zero), make((root + gap / 2) * 1.0023, zero + half));
      const both = stereo(length);
      mixInto(both, first, 0, { gain: 0.5, pan: side * options.spread });
      mixInto(both, second, 0, { gain: 0.5, pan: -side * options.spread });
      const shape = new Float32Array(length);
      for (let index = 0; index < length; index += 1) {
        const rise = Math.sin((clamp(index / SR / attack, 0, 1) * Math.PI) / 2) ** 2;
        const fall = Math.cos((clamp((index - heldLength) / SR / options.releaseSec, 0, 1) * Math.PI) / 2) ** 2;
        const told = turn === undefined ? 1 : 1 + 0.35 * clamp((index - turn) / (0.3 * SR), 0, 1);
        shape[index] = rise * fall * told;
      }
      audio = scale(both, shape);
      cache.set(key, audio);
    }
    mixInto(out, audio, start, { gain: options.weight?.(voice) ?? 1 });
  }
  return out;
};

export const veil = (audio: Stereo, cutoff: Float32Array, lowHz: number): Stereo => highpass(lowpass(audio, cutoff, 12), lowHz, 24);

export const levelLine = (points: ReadonlyArray<readonly [bar: number, dbValue: number]>, length: number): Float32Array => {
  const out = new Float32Array(length);
  let cursor = 0;
  const places = points.map(([bar, value]) => [barSample(bar), value] as const);
  for (let index = 0; index < length; index += 1) {
    while (cursor < places.length - 2 && index >= places[cursor + 1]![0]) cursor += 1;
    const [from, low] = places[cursor]!;
    const [to, high] = places[Math.min(places.length - 1, cursor + 1)]!;
    out[index] = db(low + (high - low) * clamp((index - from) / Math.max(1, to - from), 0, 1));
  }
  return out;
};
