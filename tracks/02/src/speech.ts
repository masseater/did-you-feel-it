import { readFileSync } from "node:fs";
import {
  at,
  clip,
  compress,
  curve,
  db,
  drive,
  eq,
  follow,
  mixInto,
  noise,
  normalize,
  random,
  SAW,
  scale,
  seconds,
  SR,
  stereo,
  sum,
  svf,
  toMono,
  toStereo,
  unison,
  VOICE,
  voiceLine,
  waitOf,
  width,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { keys, lead } from "./music.ts";
import { grid, HOLE, HOLES, pitch, TRACK, WAITS } from "./plan.ts";
import { train } from "./quake.ts";
import { grain } from "./voices.ts";

type Word = { word: string; from: number; to: number };
const LINES = JSON.parse(readFileSync(VOICE + "lines.json", "utf8")) as Array<{ id: string; words: Word[]; durationSec: number }>;
const QUESTION = LINES.find(({ id }) => id === "did-you-feel-it")!;

export const SPOKEN: readonly number[] = WAITS.map((bar) => grid.sec(at(bar + 1) - waitOf(TRACK)));

const plain = (word: string): string => word.toLowerCase().replaceAll(/[^a-z]/gu, "");

export const spokenEvents: Hit[] = SPOKEN.flatMap((from) =>
  QUESTION.words.map(({ word, from: start }) => ({ step: grid.stepOf(from + start), vel: 1, tag: plain(word), free: true })),
);

export const renderSpoken = (): Stereo => {
  const out = stereo(grid.length);
  const near = eq(voiceLine("dry/did-you-feel-it"), [{ kind: "lowCut", hz: 140 }, { kind: "highShelf", hz: 6000, db: 3 }]);
  const phone = voiceLine("did-you-feel-it");
  const voice = compress(sum(scale(near, db(-1)), scale(phone, db(-7))), { thresholdDb: -20, ratio: 3, attackMs: 4, releaseMs: 90, makeupDb: 5 });
  for (const from of SPOKEN) mixInto(out, voice, seconds(from));
  return out;
};

const SUNG_BARS = [108, 110, 112, 114, 116, 118, 120, 127, 135, 139, 151, 155];
const MURMURED_BARS = [84, 86];
const WORDS = ["did", "you", "feel", "it", "feel", "it"] as const;
const PLACES = [0, 3, 6, 9, 12, 14];

type Said = (typeof WORDS)[number];
type Sound = { from: number; vowel: number; tail: number; to: number; leadSec: number; breath: number; dull: number };

const SOUNDS: Record<Said, Sound> = {
  did: { from: 0.068, vowel: 0.088, tail: 0.15, to: 0.172, leadSec: 0.008, breath: 1, dull: 0 },
  you: { from: 0.183, vowel: 0.245, tail: 0.345, to: 0.364, leadSec: 0.05, breath: 0.8, dull: 0 },
  feel: { from: 0.374, vowel: 0.52, tail: 0.625, to: 0.715, leadSec: 0.12, breath: 1.35, dull: 1 },
  it: { from: 0.715, vowel: 0.722, tail: 0.845, to: 0.985, leadSec: 0.004, breath: 1, dull: 0 },
};
const BREATHY = [
  [0.178, 0.243],
  [0.372, 0.517],
  [0.9, 1.1],
] as const;

type Manner = { vel: number; air: number; coda: number; tilt: number };
type Phrase = { bar: number; bars: number; manner: Manner; notes: Note[] };

const phrase = (source: readonly Note[], bar: number, bars: number, manner: Manner): Phrase => ({
  bar,
  bars,
  manner,
  notes: source
    .filter(({ step }) => step >= at(bar) - 0.01 && step < at(bar + bars) - 0.01)
    .map((note) => ({
      ...note,
      midi: note.midi - 12,
      vel: manner.vel,
      tag: WORDS[PLACES.findLastIndex((place) => place * bars < note.step - at(bar) + 0.01)]!,
    })),
});

const PHRASES: readonly Phrase[] = [
  ...MURMURED_BARS.map((bar) => phrase(keys, bar, 2, { vel: 0.42, air: 0.6, coda: 2.4, tilt: 0.2 })),
  ...SUNG_BARS.map((bar) => phrase(lead, bar, 1, { vel: 1, air: 1, coda: 1.3, tilt: 0.42 })),
];

export const sung: Note[] = PHRASES.flatMap(({ notes }) => notes);

const BANDS = Array.from({ length: 28 }, (_, index) => 180 * (9200 / 180) ** (index / 27));
const FRAME = 48;
const HEAD_SEC = 0.05;

const analysed = (): Float32Array[] => {
  const voice = toMono(normalize(voiceLine("dry/did-you-feel-it"), 0));
  return BANDS.map((hertz) => {
    const level = follow(svf(svf(voice, "band", hertz, 5), "band", hertz, 4).map(Math.abs), 1.2, 9);
    return Float32Array.from({ length: Math.floor(level.length / FRAME) }, (_, index) => level[index * FRAME]!);
  });
};

type Path = Record<"position" | "open" | "breath" | "air" | "dull" | "rate", Float32Array>;

const pathOf = ({ bar, manner, notes }: Phrase, length: number): Path => {
  const origin = grid.sec(at(bar)) - HEAD_SEC;
  const empty = (): Float32Array => new Float32Array(length);
  const path: Path = { position: empty(), open: empty(), breath: empty(), air: empty(), dull: empty(), rate: empty() };
  const starts = notes.map(({ step }) => grid.sec(step) - origin);
  const leads = notes.map((note, index) => {
    const before = index === 0 ? Infinity : starts[index]! - starts[index - 1]!;
    if (HOLES.some((hole) => Math.abs(note.step - at(hole, HOLE.to)) < 0.01)) return 0.002;
    return Math.min(SOUNDS[note.tag as Said].leadSec, before * 0.44);
  });
  notes.forEach((note, index) => {
    const sound = SOUNDS[note.tag as Said];
    const start = starts[index]!;
    const close = grid.sec(note.step + note.len) - origin;
    const next = starts[index + 1];
    const end = next !== undefined && next - close < 0.04 ? next - leads[index + 1]! : close;
    const coda = Math.min((sound.to - sound.tail) * manner.coda, (end - start) * 0.5);
    const place = curve(
      [
        [start - leads[index]!, sound.from],
        [start, sound.vowel],
        [end - coda, sound.tail],
        [end, sound.to],
      ],
      length,
    );
    for (let sample = Math.max(0, seconds(start - leads[index]!)); sample < Math.min(length, seconds(end)); sample += 1) {
      const source = place[sample]!;
      path.position[sample] = (source * SR) / FRAME;
      path.open[sample] = 1;
      path.breath[sample] = BREATHY.some(([from, to]) => source >= from && source < to) ? 1 : 0;
      path.air[sample] = sound.breath * manner.air;
      path.dull[sample] = sound.dull;
    }
    const until = next === undefined ? length : seconds(next - leads[index + 1]! / 2);
    for (let sample = index === 0 ? 0 : seconds(start - leads[index]! / 2); sample < Math.min(length, until); sample += 1) {
      path.rate[sample] = pitch(note.midi - 1.5 * Math.exp(-Math.max(0, sample / SR - start + 0.02) / 0.02));
    }
  });
  return { ...path, open: follow(path.open, 1.5, 8), breath: follow(path.breath, 3, 6) };
};

const evened = (audio: Stereo): Stereo => {
  const power = [audio.left, audio.right].reduce((total, channel) => total + channel.reduce((sum0, value) => sum0 + value * value, 0), 0);
  return scale(audio, 1 / Math.sqrt(power / (2 * audio.left.length) + 1e-12));
};

const sungPhrase = (spoken: Phrase, envelopes: readonly Float32Array[]): Stereo => {
  const length = seconds(HEAD_SEC + (spoken.bars * 16 + 0.5) * grid.stepSec);
  const { position, open, breath, air, dull, rate } = pathOf(spoken, length);
  const source = random("sung" + String(spoken.bar));
  const pulses = train(rate, grain(), {
    speed: 9,
    periods: 1.1,
    voices: [
      { detuneCents: 0, pan: 0, level: 1 },
      { detuneCents: -9, pan: -0.8, level: 0.7, phase: 0.4 },
      { detuneCents: 9, pan: 0.8, level: 0.7, phase: 0.7 },
    ],
    random: source,
  });
  const saw = unison(SAW, rate, length, { voices: 5, cents: 10, spread: 0.8, seed: "sung" });
  const below = unison(SAW, rate.map((value) => value / 2), length, { voices: 3, cents: 7, spread: 0.6, seed: "low" });
  const tone = sum(normalize(pulses, -3), scale(saw, 0.55), scale(below, 0.5), toStereo(scale(noise(length, source), 0.4)));
  const hiss = { left: noise(length, source), right: noise(length, source) };
  const out = stereo(length);
  BANDS.forEach((hertz, band) => {
    const voiced = evened(svf(svf(tone, "band", hertz, 5), "band", hertz, 4));
    const breathed = evened(svf(svf(hiss, "band", hertz, 5), "band", hertz, 4));
    const values = envelopes[band]!;
    const tilt = (hertz / 700) ** spoken.manner.tilt;
    const shade = 1 - Math.min(1, 1800 / hertz) ** 0.8;
    for (let sample = 0; sample < length; sample += 1) {
      const place = position[sample]!;
      const whole = Math.min(values.length - 2, Math.floor(place));
      const level = (values[whole]! + (values[whole + 1]! - values[whole]!) * (place - whole)) * open[sample]!;
      const voicing = (1 - breath[sample]!) * tilt;
      const breathing = breath[sample]! * air[sample]! * (1 - shade * dull[sample]!);
      out.left[sample]! += level * (voiced.left[sample]! * voicing + breathed.left[sample]! * breathing);
      out.right[sample]! += level * (voiced.right[sample]! * voicing + breathed.right[sample]! * breathing);
    }
  });
  return out;
};

const pressed = (audio: Stereo): Stereo => {
  const placed = eq(audio, [{ kind: "lowCut", hz: 190, slope: 24 }, { kind: "lowShelf", hz: 620, db: -2 }, { kind: "bell", hz: 2300, db: 4, q: 0.6 }]);
  const even = compress(placed, { thresholdDb: -20, ratio: 4, attackMs: 2, releaseMs: 70, makeupDb: 9 });
  return width(clip(drive(even, { shape: "soft", gainDb: 3, trimDb: -2 }), { ceilingDb: -1.5, softness: 0.4 }), 1.12);
};

export const renderSung = (): Stereo => {
  const out = stereo(grid.length);
  const envelopes = analysed();
  const made = new Map<string, Stereo>();
  for (const spoken of PHRASES) {
    const key = JSON.stringify(spoken.notes.map(({ step, len, midi, tag }) => [(step - at(spoken.bar)).toFixed(2), len.toFixed(2), midi, tag]));
    const audio = made.get(key) ?? pressed(drive(normalize(sungPhrase(spoken, envelopes), 0), { shape: "tanh", gainDb: 5 }));
    made.set(key, audio);
    mixInto(out, audio, grid.sample(at(spoken.bar)) - seconds(HEAD_SEC), { gain: spoken.notes[0]!.vel });
  }
  return out;
};
