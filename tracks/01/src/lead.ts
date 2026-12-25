import {
  clamp,
  db,
  fade,
  lowpass,
  mixInto,
  peakOf,
  playAsk,
  random,
  readAudio,
  scale,
  settle,
  slice,
  SR,
  stereo,
  toMono,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { rawPath } from "./fetch.ts";
import { banked, onsetOf } from "./kit.ts";
import { blow, longClarinet, zeroOf } from "./reed.ts";
import { tuned } from "./theory.ts";

export type SingOptions = {
  seed: string;
  level?: 1 | 2 | 3;
  detuneCents?: number;
  octave?: number;
  glideMs?: number;
  vibratoCents?: number;
  releaseMs?: number;
  lateMs?: number;
  rangeDb?: number;
  settleDepth?: number;
};

const phrasesOf = (notes: readonly Note[]): Note[][] => {
  const sorted = notes.toSorted((first, second) => first.step - second.step);
  const out: Note[][] = [];
  for (const note of sorted) {
    const last = out.at(-1)?.at(-1);
    if (last !== undefined && note.glide === true && Math.abs(last.step + last.len - note.step) < 0.01) out.at(-1)!.push(note);
    else out.push([note]);
  }
  return out;
};

const smooth = (value: number): number => {
  const amount = clamp(value, 0, 1);
  return amount * amount * (3 - 2 * amount);
};

export const sing = (grid: Grid, notes: readonly Note[], options: SingOptions): Stereo => {
  const out = stereo(grid.length);
  const chance = random("sing/" + options.seed);
  const late = Math.round(((options.lateMs ?? 0) / 1000) * SR);
  const release = Math.round(((options.releaseMs ?? 110) / 1000) * SR);
  const bias = 2 ** ((options.detuneCents ?? 0) / 1200) * 2 ** (options.octave ?? 0);
  const vibrato = options.vibratoCents ?? 7;
  const range = options.rangeDb ?? 14;
  const swing = options.settleDepth ?? 0.5;
  for (const phrase of phrasesOf(notes)) {
    phrase.forEach((note, index) => {
      const before = phrase[index - 1];
      const after = phrase[index + 1];
      const start = grid.sample(note.step);
      const end = grid.sample(note.step + note.len);
      const target = tuned(note.midi) * bias;
      const leap = before === undefined ? 0 : note.midi - before.midi;
      const nextLeap = after === undefined ? 0 : after.midi - note.midi;
      const crossIn = before === undefined ? 0 : Math.round((Math.abs(leap) >= 5 ? 0.016 : 0.034) * SR);
      const crossOut = after === undefined ? release : Math.round((Math.abs(nextLeap) >= 5 ? 0.016 : 0.034) * SR);
      const loud = clamp(note.vel / 0.8, 0.1, 1.2);
      const level = options.level ?? (loud > 0.92 ? 3 : loud > 0.62 ? 2 : 1);
      const reed = longClarinet(note.midi + 12 * (options.octave ?? 0), level);
      const lead = before === undefined ? Math.round(0.03 * SR) : Math.round(crossIn / 2);
      const length = lead + end - start + crossOut;
      const slide = Math.round(((options.glideMs ?? 46) / 1000) * SR);
      const from = before === undefined || Math.abs(leap) >= 5 ? target : tuned(before.midi) * bias;
      const to = after === undefined || Math.abs(nextLeap) >= 5 ? target : tuned(after.midi) * bias;
      const rate = chance.range(4.7, 5.4);
      const turn = chance.next();
      const drift = chance.range(-2.5, 2.5);
      const wander = chance.range(0.35, 0.7);
      const frequency = new Float32Array(length);
      const gain = new Float32Array(length);
      const wobble = settle(length, { depth: note.tag === "settle" ? swing : 0, delaySec: lead / SR });
      const heldLength = end - start;
      const heldSec = heldLength / SR;
      const swell = heldSec > 0.45 ? 2.2 : 0.8;
      const base = db((Math.min(1.1, loud) - 1) * range);
      const accent = before === undefined ? 1.5 : Math.abs(leap) >= 5 ? 1.8 : 0.6;
      const bow = Math.round(0.02 * SR);
      for (let place = 0; place < length; place += 1) {
        const time = place - lead;
        const sec = time / SR;
        const arrive = smooth((time + slide / 2) / slide);
        const leave = smooth((time - (heldLength - slide / 2)) / slide);
        let pitch = from + (target - from) * arrive;
        pitch += (to - target) * leave;
        const depth = vibrato * smooth((sec - 1.1) / 0.6);
        const cents = depth * Math.sin(2 * Math.PI * (rate * sec + turn)) + drift + 2 * Math.sin(2 * Math.PI * wander * sec + turn * 6);
        frequency[place] = pitch * 2 ** (cents / 1200 + wobble[place]! / 12);
        const along = clamp(time / Math.max(1, heldLength), 0, 1);
        const arc = swell * Math.sin(Math.PI * Math.min(1, along * 1.1)) - (after === undefined ? 1.5 * along : 0);
        const push = accent * Math.exp(-Math.max(0, sec) / 0.07);
        let level01 = 1;
        if (before === undefined) level01 = smooth((place + 1) / (lead + bow));
        else if (place < crossIn) level01 = Math.sin((place / crossIn) * (Math.PI / 2));
        const remaining = length - place;
        if (after === undefined) {
          if (remaining < release) level01 *= (remaining / release) ** 1.7;
        } else if (remaining < crossOut) level01 *= Math.sin((remaining / crossOut) * (Math.PI / 2));
        gain[place] = base * db(arc + push) * level01;
      }
      const begin = before === undefined ? Math.max(0, reed.speak - Math.round(0.012 * SR)) : zeroOf(reed);
      const audio = blow(reed, { frequency, length, start: begin });
      const dull = 1500 + 9000 * loud ** 1.6;
      mixInto(out, scale(lowpass(audio, Math.min(14000, dull), 12), gain), start - lead + late);
    });
  }
  return out;
};

export const wonder = (grid: Grid, notes: readonly Note[]): Stereo =>
  playAsk(grid, notes, 0.2, ({ note, semitones, heldSec, length }) => {
    const source = longClarinet(note.midi, 2);
    const base = tuned(note.midi);
    const audio = blow(source, {
      frequency: semitones.map((value) => base * 2 ** (value / 12)),
      length,
      start: Math.max(0, source.speak - Math.round(0.014 * SR)),
    });
    const shape = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      const fall = clamp(1 - (sec - heldSec) / 0.2, 0, 1) ** 2;
      shape[index] = smooth(sec / 0.022) * (sec > heldSec ? fall : 1) * (1 + 0.4 * Math.exp(-sec / 0.05));
    }
    return scale(lowpass(audio, 3600, 12), shape);
  });

const SHORT: ReadonlyArray<readonly [string, number]> = [
  ["D2", 50], ["F2", 53], ["A#2", 58], ["D3", 62], ["F3", 65], ["A#3", 70], ["D4", 74], ["F4", 77], ["A#4", 82],
];

const SEARCH_CENTS = 99;
const FRAME = Math.round(0.006 * SR);

const centsAt = (mono: Float32Array, middle: number, near: number): { cents: number; trust: number } => {
  const window = Math.round(Math.max(700, (2.5 * SR) / near));
  let trust = -1;
  let found = 0;
  for (let cents = -SEARCH_CENTS; cents <= SEARCH_CENTS; cents += 3) {
    const lag = ((2 * SR) / near) * 2 ** (-cents / 1200);
    const whole = Math.floor(lag);
    const part = lag - whole;
    const from = Math.round(middle - (window + lag) / 2);
    let cross = 0;
    let first = 1e-9;
    let second = 1e-9;
    for (let index = Math.max(0, from); index < from + window; index += 1) {
      const a = mono[index] ?? 0;
      const b = (mono[index + whole] ?? 0) * (1 - part) + (mono[index + whole + 1] ?? 0) * part;
      cross += a * b;
      first += a * a;
      second += b * b;
    }
    const score = cross / Math.sqrt(first * second);
    if (score > trust) {
      trust = score;
      found = cents;
    }
  }
  return { cents: found, trust };
};

const flatten = (source: Stereo, near: number): Stereo => {
  const mono = toMono(source);
  const frames = Array.from({ length: Math.floor(mono.length / FRAME) }, (_, index) => centsAt(mono, index * FRAME, near));
  const trusted = frames.map(({ cents, trust }, index) => ({ index, cents, weight: index >= 2 && trust > 0.9 && Math.abs(cents) < SEARCH_CENTS ? trust : 0 }));
  const centsNear = (place: number): number => {
    for (let reach = 2.5; reach <= frames.length * 2; reach *= 2) {
      let total = 0;
      let weight = 0;
      for (const frame of trusted) {
        const share = frame.weight * Math.max(0, 1 - Math.abs(frame.index - place) / reach);
        total += share * frame.cents;
        weight += share;
      }
      if (weight > 0.5) return total / weight;
    }
    return 0;
  };
  const curve = frames.map((_, index) => centsNear(index));
  const rate: number[] = [];
  for (let position = 0; position < mono.length; ) {
    const place = Math.min(position / FRAME, curve.length - 1.001);
    const low = Math.floor(place);
    const cents = curve[low]! + (curve[low + 1]! - curve[low]!) * (place - low);
    const speed = 2 ** (-cents / 1200);
    rate.push(speed);
    position += speed;
  }
  return varispeed(source, Float32Array.from(rate));
};

export type Tongue = { midi: number; hz: number; audio: Stereo };

const cards = new Map<string, Tongue>();

export const tongued = (midi: number, level: 1 | 2 | 3, round: 1 | 2): Tongue => {
  const [name, sounding] = SHORT.reduce((best, item) => (Math.abs(item[1] - midi) < Math.abs(best[1] - midi) ? item : best));
  const hz = 440 * 2 ** ((sounding - 69) / 12);
  const key = "tongue/" + name.replace("#", "s") + "_v" + String(level) + "_r" + String(round);
  const known = cards.get(key);
  if (known !== undefined) return known;
  const audio = banked(key, () => {
    const raw = readAudio(rawPath({ source: "vsco", path: "Woodwinds/Clarinet/stac/DCClar_stac_" + name + "_v" + String(level) + "_rr" + String(round) + "_sum.wav" }));
    const start = onsetOf(raw, 0.5);
    const cut = slice(raw, Math.max(0, start - Math.round(0.006 * SR)), start + Math.round(0.7 * SR));
    const top = fade(flatten(cut, hz), 0.004, 0.2);
    return scale(top, 1 / Math.max(1e-6, peakOf(top)));
  });
  const made: Tongue = { midi: sounding, hz, audio };
  cards.set(key, made);
  return made;
};

export type PeckOptions = {
  seed: string;
  lengthSec: number;
  decaySec?: number;
  pan: (note: Note, index: number) => number;
  octave?: number;
  rangeDb?: number;
  cents?: number;
};

export const peck = (grid: Grid, notes: readonly Note[], options: PeckOptions): Stereo => {
  const out = stereo(grid.length);
  const chance = random("peck/" + options.seed);
  const made = new Map<string, Stereo>();
  notes.forEach((note, index) => {
    const level = note.vel > 0.72 ? 3 : note.vel > 0.48 ? 2 : 1;
    const round = chance.next() < 0.5 ? 1 : 2;
    const midi = note.midi + 12 * (options.octave ?? 0);
    const key = [midi, level, round].join("/");
    let audio = made.get(key);
    if (audio === undefined) {
      const source = tongued(midi, level, round);
      const moved = varispeed(source.audio, (tuned(midi) * 2 ** ((options.cents ?? 0) / 1200)) / source.hz);
      const length = Math.min(moved.left.length, Math.round(options.lengthSec * SR));
      const cut = slice(moved, 0, length);
      const shape = new Float32Array(length);
      const decay = options.decaySec ?? options.lengthSec / 2;
      for (let place = 0; place < length; place += 1) {
        const sec = place / SR;
        shape[place] = Math.exp(-Math.max(0, sec - 0.02) / decay) * Math.min(1, (length - place) / (0.012 * SR));
      }
      audio = scale(cut, shape);
      made.set(key, audio);
    }
    const start = grid.sample(note.step) - Math.round(0.006 * SR * (tongued(midi, level, round).hz / tuned(midi)));
    mixInto(out, audio, start, { gain: db((Math.min(1, note.vel) - 1) * (options.rangeDb ?? 18)), pan: options.pan(note, index) });
  });
  return out;
};
