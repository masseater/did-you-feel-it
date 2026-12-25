import {
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  random,
  scale,
  seconds,
  slice,
  SR,
  stereo,
  svf,
  toStereo,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { stationAt } from "./earth.ts";
import { boxTap, decay, once, thud, tok } from "./kit.ts";
import { arrival, noiseBefore, record } from "./waves.ts";

const BAR = 16;

const slope = (audio: Float32Array): Float32Array => {
  const out = new Float32Array(audio.length);
  for (let index = 1; index < out.length; index += 1) out[index] = audio[index]! - 0.97 * audio[index - 1]!;
  return out;
};

const rms = (audio: Float32Array): number => {
  let total = 0;
  for (let index = 0; index < audio.length; index += 1) total += audio[index]! ** 2;
  return Math.sqrt(total / Math.max(1, audio.length));
};

const segment = (degree: number, lengthSec: number): Float32Array =>
  once(["segment", stationAt(degree).file, lengthSec.toFixed(3)].join("/"), () => {
    const { audio, first } = record(degree);
    const start = Math.max(0, first - seconds(0.003));
    const cut = fade(slope(highpass(audio.slice(start, start + seconds(lengthSec)), 70, 12)), 0, 0.06);
    const level = rms(cut);
    return level > 0 ? scale(cut, 0.1 / level) : cut;
  });

export const loudnessAt = (degree: number, softness = 0.22): number => {
  const peak = stationAt(degree).peakUmPerSec;
  return Math.min(1.25, (peak / 30) ** softness);
};

export const bed = (grid: Grid, bars: ReadonlyArray<readonly [from: number, to: number]>, softness = 0.22): Stereo => {
  const out = stereo(grid.length);
  const barSec = grid.sec(BAR);
  for (const [from, to] of bars) {
    for (let bar = from; bar < to; bar += 1) {
      const own = segment(Math.max(3, bar), barSec + 0.05);
      const near = segment(Math.max(3, bar + (bar % 2 === 0 ? 1 : -1)), barSec + 0.05);
      const length = own.length;
      const piece = stereo(length);
      for (let index = 0; index < length; index += 1) {
        const side = 0.55 * (near[index] ?? 0);
        piece.left[index] = own[index]! + side;
        piece.right[index] = own[index]! - side;
      }
      const early = bar < 5 ? lowpass(piece, 260 * 2 ** (bar * 0.75), 12) : piece;
      mixInto(out, fade(early, 0.0015, 0.05), grid.sample(bar * BAR) - seconds(0.003), { gain: loudnessAt(bar, softness) });
    }
  }
  return out;
};

const scattered = (source: Float32Array, length: number, seed: string): Float32Array => {
  const chance = random("scattered/" + seed);
  const size = Math.min(source.length, seconds(0.32));
  const hop = Math.floor(size / 2);
  const out = new Float32Array(length);
  for (let start = -hop; start < length; start += hop) {
    const from = Math.floor(chance.next() * Math.max(1, source.length - size));
    const turned = chance.next() < 0.5;
    const sign = chance.next() < 0.5 ? -1 : 1;
    for (let index = 0; index < size; index += 1) {
      const position = start + index;
      if (position < 0 || position >= length) continue;
      const value = source[from + (turned ? size - 1 - index : index)] ?? 0;
      out[position]! += sign * value * Math.sin((Math.PI * index) / size);
    }
  }
  return out;
};

export const stationNoise = (
  grid: Grid,
  spans: ReadonlyArray<{ from: number; to: number; degrees: readonly [number, number]; semitones?: number }>,
): Stereo => {
  const out = stereo(grid.length);
  for (const { from, to, degrees, semitones } of spans) {
    const start = grid.sample(from * BAR);
    const length = Math.min(grid.length, grid.sample(to * BAR)) - start;
    const [left, right] = degrees.map((degree, side) => {
      const source = noiseBefore(degree);
      const level = rms(source);
      return scattered(scale(pitched(source, semitones ?? 0), 0.1 / Math.max(1e-6, level)), length, [from, degree, side].join("/"));
    });
    mixInto(out, { left: left!, right: right! }, start);
  }
  return out;
};

export const primary = (): readonly Stereo[] =>
  once("primary", () =>
    ([2, 3, 5] as const).map((index) =>
      normalize(
        eq(
          layer(
            { audio: boxTap(index, -5), gainDb: 0 },
            { audio: decay(boxTap(4, 7), [[0, 0], [12, -4], [40, -30], [60, -60]]), gainDb: -8 },
          ),
          [
            { kind: "lowCut", hz: 170, slope: 24 },
            { kind: "bell", hz: 330, db: 2, q: 1.2 },
          ],
        ),
        0,
      ),
    ),
  );

export const secondary = (): Stereo =>
  once("secondary", () => {
    const base = thud();
    const boom = decay(lowpass(pitched(base, -2), 900, 12), [
      [0, 0],
      [70, -2],
      [180, -12],
      [330, -30],
      [460, -60],
    ]);
    return normalize(eq(drive(boom, { shape: "soft", gainDb: 5 }), [{ kind: "lowCut", hz: 42, slope: 24 }]), 0);
  });

export const pair = (grid: Grid, events: readonly Hit[], echoed: boolean): Stereo => {
  const out = stereo(grid.length);
  for (const hit of events) {
    const degree = Math.max(3, Math.floor(hit.step / BAR));
    const at = grid.sample(hit.step);
    const gain = db((Math.min(1, hit.vel) - 1) * 18);
    mixInto(out, tok(0, echoed), at, { gain, pan: echoed ? 0.3 : -0.12 });
    mixInto(out, once("thin/" + stationAt(degree).file, () => highpass(waveHit(degree, 0.3), 260, 24)), at, { gain: gain * db(-12), pan: echoed ? 0.3 : -0.12 });
  }
  return out;
};

export const waveHit = (degree: number, lengthSec: number): Stereo =>
  once(["wave", stationAt(degree).file, lengthSec.toFixed(2)].join("/"), () =>
    toStereo(normalize(fade(highpass(slope(arrival(degree, lengthSec)), 90, 24), 0.0003, lengthSec * 0.7), 0)),
  );

export const knock = (grid: Grid, events: readonly Hit[], options: { waveDb: number; bodyDb: number; lengthSec: number; bodies: readonly Stereo[] }): Stereo => {
  const out = stereo(grid.length);
  events.forEach((hit, index) => {
    const degree = Math.max(3, Math.floor(hit.step / BAR));
    const at = grid.sample(hit.step);
    const body = options.bodies[index % options.bodies.length]!;
    const gain = db((Math.min(1, hit.vel) - 1) * 18);
    mixInto(out, body, at, { gain: gain * db(options.bodyDb) });
    if (options.waveDb > -60) mixInto(out, waveHit(degree, options.lengthSec), at, { gain: gain * db(options.waveDb) });
  });
  return out;
};

export const resonate = (source: Stereo, grid: Grid, notes: readonly Note[], options: { q: number; tones: readonly (readonly [ratio: number, gain: number])[]; attackSec: number; releaseSec: number }): Stereo => {
  const out = stereo(grid.length);
  notes.forEach((note, order) => {
    const start = grid.sample(note.step);
    const length = Math.min(grid.length - start, grid.sample(note.step + note.len) - start + seconds(options.releaseSec));
    if (length <= 0) return;
    const cut = slice(source, start, start + length);
    const lean = order % 2 === 0 ? 0.7 : 1;
    const voice = stereo(length);
    for (const [ratio, gain] of options.tones) {
      const frequency = hz(note.midi) * ratio;
      if (frequency > 9000) continue;
      const q = Math.min(700, options.q * (frequency / 200) ** 0.8);
      const left = svf(svf(cut.left, "band", frequency * 0.9992, q), "band", frequency, q * 0.35);
      const right = svf(svf(cut.right, "band", frequency * 1.0008, q), "band", frequency, q * 0.35);
      const lift = gain * Math.sqrt(q);
      for (let index = 0; index < length; index += 1) {
        voice.left[index]! += left[index]! * lift;
        voice.right[index]! += right[index]! * lift;
      }
    }
    const held = length / SR - options.releaseSec;
    const shape = curve([[0, 0], [Math.min(options.attackSec, held * 0.5), 1], [held, 1], [length / SR, 0]], length);
    mixInto(out, scale(voice, shape), start, { gain: note.vel * lean });
  });
  return out;
};
