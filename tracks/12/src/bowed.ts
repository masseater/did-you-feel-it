import {
  fade,
  fft,
  hz,
  midi,
  normalize,
  rmsDb,
  db,
  sample,
  scale,
  slice,
  SR,
  stereo,
  strongestHz,
  varispeed,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { pitchAt, readerOf, sharesOf, turnsAt, type RingNote, type Shade } from "./ring.ts";
import { ASSETS } from "./sources.ts";

type Take = { file: string; label: string; fromSec: number; toSec: number };

const TAKES: readonly Take[] = [
  { file: "vibes_E3", label: "E4", fromSec: 1.4, toSec: 7.2 },
  { file: "vibes_G3", label: "G4", fromSec: 1.6, toSec: 7.4 },
  { file: "vibes_D4", label: "D5", fromSec: 1.4, toSec: 8.2 },
  { file: "glass_D#4", label: "D#5", fromSec: 1, toSec: 15 },
  { file: "glass_F#4", label: "F#5", fromSec: 1, toSec: 14 },
  { file: "glass_A#4", label: "A#5", fromSec: 1.5, toSec: 14 },
  { file: "glass_D5", label: "D6", fromSec: 0.6, toSec: 9 },
];

type Loop = { hertz: number; length: number; left: readonly [Float32Array, Float32Array]; right: readonly [Float32Array, Float32Array] };

const levelled = (audio: Stereo): Stereo => {
  const cell = Math.round(SR * 0.25);
  const count = Math.max(2, Math.ceil(audio.left.length / cell));
  const levels = Array.from({ length: count }, (_, index) => rmsDb(audio, index * cell, Math.min(audio.left.length, (index + 1) * cell)));
  const target = [...levels].sort((first, second) => first - second)[Math.floor(count / 2)]!;
  const gain = Float32Array.from({ length: audio.left.length }, (_, index) => {
    const place = Math.max(0, Math.min(count - 1, index / cell - 0.5));
    const whole = Math.min(count - 2, Math.floor(place));
    const here = levels[whole]! + (levels[whole + 1]! - levels[whole]!) * (place - whole);
    return db(Math.max(-9, Math.min(9, (target - here) * 0.8)));
  });
  return scale(audio, gain);
};

const looped = (audio: Stereo, crossSec: number): Stereo => {
  const cross = Math.round(crossSec * SR);
  const length = audio.left.length - cross;
  const join = (channel: Float32Array): Float32Array => {
    const out = channel.slice(0, length);
    for (let index = 0; index < cross; index += 1) {
      const angle = ((index / cross) * Math.PI) / 2;
      out[index] = channel[index]! * Math.sin(angle) + channel[length + index]! * Math.cos(angle);
    }
    return out;
  };
  return { left: join(audio.left), right: join(audio.right) };
};

const quadrature = (channel: Float32Array): readonly [Float32Array, Float32Array] => {
  const size = channel.length;
  const real = Float64Array.from(channel);
  const imaginary = new Float64Array(size);
  fft(real, imaginary);
  for (let bin = 0; bin < size; bin += 1) {
    const share = bin === 0 || bin === size / 2 ? 1 : bin < size / 2 ? 2 : 0;
    real[bin]! *= share;
    imaginary[bin]! *= share;
  }
  fft(real, imaginary, true);
  return [Float32Array.from(real), Float32Array.from(imaginary)];
};

const built = new Map<string, Loop>();

const loopOf = ({ file, label, fromSec, toSec }: Take): Loop => {
  const ready = built.get(file);
  if (ready !== undefined) return ready;
  const recorded = slice(sample(ASSETS + "glass/" + file + ".flac"), Math.round(fromSec * SR), Math.round(toSec * SR));
  const wanted = hz(midi(label));
  const heard = strongestHz(recorded, wanted * 0.94, wanted * 1.06, 0, recorded.left.length);
  const smooth = looped(levelled(recorded), 1);
  const size = 2 ** Math.floor(Math.log2(smooth.left.length));
  const squeeze = smooth.left.length / size;
  const even = varispeed({ left: extended(smooth.left), right: extended(smooth.right) }, squeeze);
  const exact = scale(slice(even, 0, size), db(-20 - rmsDb(slice(even, 0, size))));
  const loop: Loop = { hertz: heard * squeeze, length: size, left: quadrature(exact.left), right: quadrature(exact.right) };
  built.set(file, loop);
  return loop;
};

const extended = (channel: Float32Array): Float32Array => {
  const out = new Float32Array(channel.length + 64);
  out.set(channel);
  out.set(channel.slice(0, 64), channel.length);
  return out;
};

const nearest = (target: number): Take => TAKES.reduce((best, take) => (Math.abs(midi(take.label) - target) < Math.abs(midi(best.label) - target) ? take : best));

const BLOCK = 32;

export const bowed = (
  grid: Grid,
  notes: readonly RingNote[],
  options: { above?: number; attackSec?: number; releaseSec?: number; level?: Shade } = {},
): Stereo => {
  const out = stereo(grid.length);
  notes.forEach((note, order) => {
    const above = options.above ?? 0;
    const attack = Math.max(1, Math.round((options.attackSec ?? 0.18) * SR));
    const release = Math.max(1, Math.round((options.releaseSec ?? note.releaseSec ?? 0.3) * SR));
    const start = grid.sample(note.step);
    const held = grid.sample(note.step + note.len) - start;
    const end = Math.min(grid.length - start, held + release);
    if (start >= grid.length || start + held + release <= 0) return;
    const loop = loopOf(nearest(note.midi + above));
    const middle = (note.weights.length - 1) / 2;
    const sharesAt = sharesOf(note);
    const partials = note.weights.map((weight, index) => {
      const place = middle === 0 ? 0 : ((index - middle) / middle) * note.spread;
      const angle = ((place + 1) * Math.PI) / 4;
      return { offset: index - middle, left: weight * Math.cos(angle) * Math.SQRT2, right: weight * Math.sin(angle) * Math.SQRT2 };
    });
    let read = ((order * 0.377 + above * 0.11) % 1) * loop.length;
    const first = Math.max(0, Math.floor(-start / BLOCK) * BLOCK);
    for (let base = first; base < end; base += BLOCK) {
      const count = Math.min(BLOCK, end - base);
      const step = grid.stepOf((start + base) / SR);
      const ahead = grid.stepOf((start + base + BLOCK) / SR);
      const turns = turnsAt(note.split, step);
      const move = (turnsAt(note.split, ahead) - turns) / BLOCK;
      const rate = hz(pitchAt(note, step) + above) / loop.hertz;
      const shares = sharesAt(step);
      const nextShares = sharesAt(ahead);
      const time = base;
      for (const { offset, left, right } of partials) {
        const from = offset * turns * 2 * Math.PI;
        const by = offset * move * 2 * Math.PI;
        const which = offset === 0 ? 0 : 1;
        const share = shares[which];
        const shareStep = (nextShares[which] - share) / BLOCK;
        for (let index = 0; index < count; index += 1) {
          const place = start + time + index;
          if (place < 0) continue;
          const at = read + index * rate;
          const whole = Math.floor(at);
          const part = at - whole;
          const near = whole % loop.length;
          const next = (whole + 1) % loop.length;
          const age = time + index;
          const rise = age < attack ? age / attack : 1;
          const fall = age < held ? 1 : 1 - (age - held) / release;
          const level = Math.sin((rise * Math.PI) / 2) * fall * fall * note.vel * (share + shareStep * index);
          const cos = Math.cos(from + by * index);
          const sin = Math.sin(from + by * index);
          const [leftReal, leftImaginary] = loop.left;
          const [rightReal, rightImaginary] = loop.right;
          const a = leftReal[near]! + (leftReal[next]! - leftReal[near]!) * part;
          const b = leftImaginary[near]! + (leftImaginary[next]! - leftImaginary[near]!) * part;
          const c = rightReal[near]! + (rightReal[next]! - rightReal[near]!) * part;
          const d = rightImaginary[near]! + (rightImaginary[next]! - rightImaginary[near]!) * part;
          out.left[place]! += (a * cos - b * sin) * level * left;
          out.right[place]! += (c * cos - d * sin) * level * right;
        }
      }
      read = (read + count * rate) % loop.length;
    }
  });
  if (options.level === undefined) return out;
  const shade = readerOf(options.level);
  const gain = new Float32Array(grid.length);
  for (let index = 0; index < gain.length; index += BLOCK) gain.fill(db(shade(grid.stepOf(index / SR))), index, index + BLOCK);
  return scale(out, gain);
};

const CHIMES = ["E3", "G#3", "C4", "E4", "G#4", "C5", "E5"] as const;

export const chime = (pitch: number, lengthSec: number, softness = 0): Stereo => {
  const label = CHIMES.reduce((best, name) => (Math.abs(midi(name) + 12 - pitch) < Math.abs(midi(best) + 12 - pitch) ? name : best));
  const recorded = sample(ASSETS + "glass/chime_" + label + ".flac");
  const wanted = hz(midi(label) + 12);
  const heard = strongestHz(recorded, wanted * 0.95, wanted * 1.05, SR * 0.5, SR * 1.5);
  const rate = hz(pitch) / heard;
  const tuned = varispeed(slice(recorded, 0, Math.round(lengthSec * SR * rate)), rate);
  return fade(normalize(tuned, 0), softness, Math.min(1, lengthSec / 3));
};
