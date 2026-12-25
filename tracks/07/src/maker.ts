import {
  adsr,
  at,
  cored,
  db,
  eq,
  fade,
  highpass,
  knocks,
  layer,
  lowpass,
  mixInto,
  needle,
  normalize,
  play,
  playAsk,
  scale,
  seated,
  seconds,
  settle,
  slice,
  stereo,
  strike,
  strokes,
  sum,
  toMono,
  toStereo,
  trimStart,
  varispeed,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { boxTap, once, raw, snare } from "./kit.ts";
import { waveHit } from "./quake.ts";
import { BRANCHES } from "./score.ts";
import { arrival, record } from "./waves.ts";

const HAND_HZ = 165;

const seatedKnocks = (): readonly Stereo[] =>
  once("hand-knocks", () => knocks({ hz: HAND_HZ, from: 0.75 }).map((one) => normalize(trimStart(toStereo(toMono(one)), -16, 0.3), 0)));

export const handKnock = (index: number): Stereo => {
  const pool = seatedKnocks();
  return pool[(index * 7) % pool.length]!;
};

export const knockBeforeDrop = (grid: Grid, hits: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  hits.forEach((hit, index) => {
    const degree = Math.floor(hit.step / 16);
    const one = layer(
      { audio: handKnock(index + 2), gainDb: 0 },
      { audio: boxTap(3, -5), gainDb: -7 },
      { audio: highpass(waveHit(degree, 0.2), 300, 24), gainDb: -15 },
    );
    mixInto(out, seated(normalize(one, 0), { roomDb: -8 }), grid.sample(hit.step), { gain: db((hit.vel - 1) * 8), pan: 0.2 });
  });
  return out;
};

export const coredSnare = (semitones: number, take: number): Stereo =>
  once(["cored", semitones, take].join("/"), () => normalize(cored(snare(semitones), { hz: HAND_HZ * 2 ** ((semitones - 1) / 12), mixDb: -8, take }), 0));

export const unwinding = (grid: Grid, hits: readonly Hit[], late: number): Stereo => {
  const fall = (_: Hit, index: number): number => -0.45 * (index % 6);
  const snared = hits.filter((hit) => hit.step >= at(32));
  const boxed = hits.filter((hit) => hit.step < at(32));
  const card = normalize(layer({ audio: boxTap(3, 1), gainDb: 0 }, { audio: boxTap(4, 8), gainDb: -6 }, { audio: handKnock(1), gainDb: -4 }), 0);
  const first = coredSnare(1, 4);
  const second = coredSnare(0, 9);
  return sum(
    strike(grid, boxed, card, { choke: true, velocityDb: 14, pitch: fall }),
    strike(grid, snared.filter((hit) => hit.step < at(late)), first, { choke: true, velocityDb: 14, pitch: fall }),
    strike(grid, snared.filter((hit) => hit.step >= at(late)), second, { choke: true, velocityDb: 14, pitch: fall }),
    scale(strike(grid, snared, card, { choke: true, velocityDb: 14, pitch: fall }), db(-7)),
  );
};

const GLASS = { name: "glass-eflat", midi: 75.21 } as const;

const evenGlass = (): Stereo =>
  once("even-glass", () => {
    const source = slice(trimStart(raw(GLASS.name), -30), seconds(0.75), seconds(14));
    const mono = toMono(source);
    const length = mono.length;
    const window = seconds(0.03);
    const level = new Float32Array(length);
    let held = 0;
    const speed = 1 - Math.exp(-1 / window);
    for (let index = 0; index < length; index += 1) {
      held += speed * (mono[index]! ** 2 - held);
      level[index] = Math.sqrt(held);
    }
    const gain = new Float32Array(length);
    for (let index = 0; index < length; index += 1) gain[index] = 0.2 / Math.max(0.004, level[Math.min(length - 1, index + window)]!);
    return highpass(lowpass(scale(source, gain), 9000, 12), 240, 24);
  });

const glassAt = (semitones: Float32Array, midi: number, offsetSec: number): Stereo =>
  varispeed(
    slice(evenGlass(), seconds(offsetSec)),
    semitones.map((value) => 2 ** ((midi - GLASS.midi + value) / 12)),
  );

export const askOnGlass = (grid: Grid, notes: readonly Note[]): Stereo =>
  playAsk(grid, notes, 0.9, ({ note, semitones, heldSec, length }) => {
    const seedSec = (note.step % 7) * 0.4;
    const low = glassAt(semitones, note.midi, seedSec);
    const high = glassAt(semitones, note.midi + 12, seedSec + 0.3);
    const both = layer({ audio: low, gainDb: 0 }, { audio: high, gainDb: -7 });
    return scale(both, adsr({ attack: 0.018, decay: 0.25, sustain: 0.72, release: 0.8, bend: 3 }, heldSec, length));
  });

export const lastWord = (grid: Grid, notes: readonly Note[]): Stereo =>
  play(grid, notes, 1.1, ({ note, heldSec, length }) => {
    const shake = settle(length, { depth: 0.55 });
    const main = glassAt(shake, note.midi, 1.1);
    const above = glassAt(shake, note.midi + 12, 2.3);
    const both = layer({ audio: main, gainDb: 0 }, { audio: above, gainDb: -13 });
    return scale(both, adsr({ attack: 0.05, decay: 0.4, sustain: 0.85, release: 1, bend: 2 }, heldSec, length));
  });

const barMotion = (degree: number, length: number): Float32Array => {
  const { audio, first } = record(Math.max(3, degree));
  const cut = audio.slice(Math.max(0, first - seconds(0.003)), first + length);
  let power = 0;
  for (let index = 0; index < cut.length; index += 1) power += cut[index]! ** 2;
  return scale(cut, 0.1 / Math.sqrt(power / Math.max(1, cut.length) + 1e-12));
};

export const writeBars = (grid: Grid, from: number, to: number, degreeOf: (bar: number) => number): Float32Array => {
  const start = grid.sample(from * 16);
  const motion = new Float32Array(grid.sample(to * 16) - start);
  for (let bar = Math.floor(from); bar < to; bar += 1) {
    const position = grid.sample(bar * 16) - start;
    const length = grid.sample((bar + 1) * 16) - grid.sample(bar * 16);
    const piece = barMotion(degreeOf(bar), length);
    for (let index = 0; index < piece.length; index += 1) {
      const place = position + index;
      if (place >= 0 && place < motion.length) motion[place] = piece[index]!;
    }
  }
  return needle(motion, motion.length, { seed: "bars/" + String(from), exponent: 0.75, floor: 0.01 });
};

const bright = (audio: Stereo): Stereo => eq(audio, [{ kind: "lowCut", hz: 260, slope: 24 }, { kind: "highShelf", hz: 4500, db: 2 }]);

const SMOOTH_TAKES = new Map<number, string>([[BRANCHES, "/k"]]);

export const writeHole = (degree: number, lengthSec: number): Stereo =>
  once(["hole", degree, lengthSec.toFixed(3)].join("/"), () => {
    const seed = "hole/" + String(degree) + (SMOOTH_TAKES.get(degree) ?? "");
    const line = needle(arrival(degree, lengthSec * 1.2), seconds(lengthSec), { seed, exponent: 0.5, floor: 0.12 });
    return normalize(bright(seated(fade(line, 0.004, 0.02), { roomDb: -14 })), 0);
  });

export const stroke = (index: number): Stereo =>
  once("stroke/" + String(index), () => {
    const pool = strokes({ from: 0.72, to: 0.98 });
    return normalize(bright(seated(pool[(index * 5) % pool.length]!, { roomDb: -9 })), 0);
  });

export const lifted = (): Stereo =>
  once("lifted", () => {
    const pool = strokes({ from: 0.97 });
    const longest = pool.reduce((best, one) => (one.left.length > best.left.length ? one : best));
    return normalize(bright(seated(longest, { roomDb: -7 })), 0);
  });

export const placed = (line: Float32Array): Stereo => normalize(bright(seated(line, { roomDb: -13 })), 0);
