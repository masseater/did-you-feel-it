import {
  chorus,
  clip,
  compress,
  drive,
  eq,
  highpass,
  ladder,
  lowpass,
  mixInto,
  normalize,
  phaser,
  playAsk,
  random,
  SAW,
  scale,
  seconds,
  settle,
  SR,
  squash,
  stereo,
  sum,
  unison,
  vowel,
  width,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { RAVELS } from "./music.ts";
import { grid, pitch } from "./plan.ts";
import { buildHit, grainFrom, train, type Grain, type PulseVoice } from "./quake.ts";

let hitCache: Float32Array | undefined;
export const hit = (): Float32Array => (hitCache ??= buildHit());

let grainCache: Grain | undefined;
export const grain = (): Grain => (grainCache ??= grainFrom(hit()));

const line = (length: number, value: (sec: number, amount: number) => number): Float32Array =>
  Float32Array.from({ length }, (_, index) => value(index / SR, index / length));

const smooth = (amount: number): number => {
  const held = Math.min(1, Math.max(0, amount));
  return held * held * (3 - 2 * held);
};

const gateShape = (length: number, heldSec: number, attack: number, release: number): Float32Array =>
  line(length, (sec) => {
    const rise = Math.min(1, sec / attack);
    const fall = sec <= heldSec ? 1 : Math.max(0, 1 - (sec - heldSec) / release);
    return rise * fall * fall;
  });

export const placeNotes = (
  list: readonly Note[],
  releaseSec: number,
  keyOf: (note: Note, index: number) => string,
  make: (note: Note, heldSec: number, length: number, key: string) => Stereo,
): Stereo => {
  const out = stereo(grid.length);
  const made = new Map<string, Stereo>();
  list.forEach((note, index) => {
    const heldSec = grid.sec(note.len);
    const key = [note.midi.toFixed(2), note.len.toFixed(3), keyOf(note, index)].join("/");
    let audio = made.get(key);
    if (audio === undefined) {
      audio = make(note, heldSec, seconds(heldSec + releaseSec), key);
      made.set(key, audio);
    }
    mixInto(out, audio, grid.sample(note.step), { gain: note.vel });
  });
  return out;
};

const LEAD_VOICES: readonly PulseVoice[] = [
  { detuneCents: 0, pan: 0, level: 1 },
  { detuneCents: -7, pan: -0.55, level: 0.7, phase: 0.31 },
  { detuneCents: 7.5, pan: 0.55, level: 0.7, phase: 0.62 },
  { detuneCents: -15, pan: 0.9, level: 0.5, phase: 0.17 },
  { detuneCents: 14, pan: -0.9, level: 0.5, phase: 0.83 },
];

const LONG_SEC = 0.3;
const still = (length: number): Float32Array => new Float32Array(length);

export const leadNote = (note: Note, heldSec: number, length: number, from: number | undefined, bend?: Float32Array): Stereo => {
  const source = random("lead" + String(note.midi));
  const glideSec = note.glide === true ? 0.085 : 0.028;
  const startMidi = note.glide === true && from !== undefined ? from : note.midi - 1.2;
  const sway = bend ?? (heldSec > LONG_SEC ? settle(length, { depth: 0.8, delaySec: glideSec }) : still(length));
  const rate = sway.map((moved, index) => pitch(startMidi + (note.midi - startMidi) * smooth(index / SR / glideSec) + moved));
  const bright = line(length, (sec) => 6.2 + 5.5 * Math.exp(-sec / 0.09));
  const pulses = train(rate, grain(), { speed: bright, periods: 1.7, alternate: 0.12, voices: LEAD_VOICES, random: source });
  const under = train(rate.map((value) => value / 2), grain(), { speed: 5, periods: 1.6, random: source });
  const saw = unison(SAW, rate, length, { voices: 7, cents: 17, spread: 0.95, seed: "lead" });
  const cutoff = line(length, (sec) => 1500 + 6200 * Math.exp(-sec / 0.16) + (note.glide === true ? 2600 * smooth(sec / 0.1) : 900));
  const mixed = sum(
    scale(normalize(pulses, 0), 0.62),
    scale(normalize(under, 0), 0.2),
    scale(ladder(saw, cutoff, { resonance: 0.12, drive: 1.1 }), 0.5),
  );
  const shaped = drive(eq(mixed, [{ kind: "lowCut", hz: 190, slope: 24 }, { kind: "bell", hz: 1900, db: 3.5, q: 0.7 }]), {
    shape: "tanh",
    gainDb: 6,
    trimDb: -3,
  });
  const envelope = line(length, (sec) => {
    const rise = Math.min(1, sec / 0.0025);
    const body = 0.72 + 0.28 * Math.exp(-sec / 0.07);
    const fall = sec <= heldSec ? 1 : Math.max(0, 1 - (sec - heldSec) / 0.045);
    return rise * body * fall * fall;
  });
  return scale(shaped, envelope);
};

export const renderLead = (list: readonly Note[]): Stereo => {
  const ordered = list.toSorted((first, second) => first.step - second.step);
  const before = new Map(ordered.map((note, index) => [note, ordered[index - 1]?.midi]));
  return placeNotes(
    ordered,
    0.05,
    (note) => (note.glide === true ? "g" + String(before.get(note)) : "s"),
    (note, heldSec, length) => leadNote(note, heldSec, length, before.get(note)),
  );
};

export const renderLeadAsk = (list: readonly Note[]): Stereo =>
  playAsk(grid, list, 0.05, ({ note, semitones, heldSec, length }) => leadNote(note, heldSec, length, undefined, semitones));

type Mouth = { from: string; to: string; path: (amount: number) => number; formant: (amount: number) => number };

const MOUTHS: readonly Mouth[] = [
  { from: "u", to: "a", path: (x) => smooth(x * 2.2) * (1 - 0.55 * smooth((x - 0.6) / 0.4)), formant: (x) => 1.6 + 2.6 * smooth(x * 2) },
  { from: "o", to: "e", path: (x) => Math.sin(Math.PI * Math.min(1, x * 1.15)) ** 0.8, formant: (x) => 1.5 + 1.8 * Math.sin(Math.PI * Math.min(1, x)) },
  { from: "a", to: "i", path: (x) => smooth(x * 1.4), formant: (x) => 3.8 - 1.4 * x },
  { from: "i", to: "o", path: (x) => smooth(x * 1.7), formant: (x) => 3.4 - 1.8 * smooth(x * 1.5) },
  { from: "a", to: "u", path: (x) => smooth(x * 1.8), formant: (x) => 2.8 - 1.2 * x },
  { from: "e", to: "a", path: (x) => smooth(x * 2), formant: (x) => 2.4 + 0.8 * x },
  { from: "i", to: "u", path: (x) => smooth((x - 0.12) * 1.5), formant: (x) => 5.2 - 3 * smooth(x * 1.2) },
  { from: "i", to: "a", path: (x) => smooth(x * 2.4), formant: (x) => 4.6 - 1.2 * x },
];

const MOUTH_BY_STEP: Record<number, number> = { 0: 0, 3: 1, 6: 2, 8: 3, 9: 3, 10: 1, 12: 4, 14: 5, 5: 5, 13: 1 };

const RISEN_BARS = new Set(RAVELS.map(({ bar }) => bar));

const mouthOf = (note: Note): number => {
  if (RISEN_BARS.has(Math.floor(note.step / 16))) return note.len > 2.5 ? 6 : 7;
  return MOUTH_BY_STEP[Math.round(note.step) % 16] ?? 1;
};

const HARDNESS: Record<string, number> = { answer: 0.6, risen: 0.8, settle: 0.65, drive: 0.35, gallop: 0.45, touch: 0 };
const SHAKE = 1.4;
const shakeOf = (note: Note, length: number): Float32Array => (note.tag === "settle" ? settle(length, { depth: SHAKE }) : still(length));

export const growl = (source: Stereo, mouth: { from: string; to: string; morph: Float32Array }, hard: number): Stereo => {
  const first = drive(highpass(source, 45, 12), { shape: "tanh", gainDb: 9 + 4 * hard, bias: 0.16 });
  const spoken = vowel(first, mouth.from, mouth.to, mouth.morph, 0.62);
  const body = lowpass(first, 1700, 12);
  const blended = sum(scale(spoken, 1.5), scale(body, 0.42));
  const second = drive(eq(blended, [{ kind: "lowCut", hz: 70, slope: 24 }, { kind: "bell", hz: 1250, db: 3, q: 0.8 }]), {
    shape: "soft",
    gainDb: 11 + 5 * hard,
  });
  const moved = phaser(second, { center: mouth.morph.map((value) => 420 * 6 ** value), stages: 4, feedback: 0.25, mix: 0.32 });
  const bitten = drive(eq(moved, [{ kind: "bell", hz: 330, db: -2.5, q: 1 }, { kind: "highShelf", hz: 3500, db: 5 }]), {
    shape: "tanh",
    gainDb: 5,
    trimDb: -2,
  });
  return eq(bitten, [{ kind: "lowCut", hz: 88, slope: 24 }, { kind: "highCut", hz: 11500, slope: 12 }]);
};

export const bassNote = (note: Note, heldSec: number, length: number, mouthIndex: number, hard: number): Stereo => {
  const mouth = MOUTHS[mouthIndex]!;
  const source = random("bass" + String(note.midi) + String(mouthIndex));
  const rate = shakeOf(note, length).map((moved, index) => pitch(note.midi + 5 * Math.exp(-index / SR / 0.012) + moved));
  const speed = line(length, (_, amount) => mouth.formant(Math.min(1, amount * (length / SR / heldSec))));
  const middle = train(rate, grain(), { speed, periods: 1.45, alternate: 0.4, jitter: 0.004, random: source });
  const sides = train(rate, grain(), {
    speed: speed.map((value) => value * 1.35),
    periods: 1.2,
    alternate: 0.2,
    voices: [
      { detuneCents: -11, pan: -1, level: 1, phase: 0.4 },
      { detuneCents: 12, pan: 1, level: 1, phase: 0.7 },
    ],
    random: source,
  });
  const morph = line(length, (sec) => mouth.path(Math.min(1, sec / heldSec)));
  const center = growl(normalize(middle, -3), { from: mouth.from, to: mouth.to, morph }, hard);
  const edges = highpass(growl(normalize(sides, -5), { from: mouth.from, to: mouth.to, morph }, hard * 0.6), 420, 24);
  const mixed = squash(sum(center, scale(edges, 0.42)), { amount: 0.55, crossovers: [240, 2600] });
  return scale(clip(normalize(mixed, 1.5), { ceilingDb: -1, softness: 0.4 }), gateShape(length, heldSec, 0.002, 0.03));
};

export const renderBass = (list: readonly Note[]): Stereo =>
  placeNotes(
    list,
    0.035,
    (note) => String(mouthOf(note)) + (note.tag ?? ""),
    (note, heldSec, length) => bassNote(note, heldSec, length, mouthOf(note), HARDNESS[note.tag ?? ""] ?? 0),
  );

export const renderSub = (list: readonly Note[]): Stereo =>
  placeNotes(
    list,
    0.03,
    (note) => note.tag ?? "",
    (note, heldSec, length) => {
      const shake = shakeOf(note, length);
      const out = new Float32Array(length);
      let phase = 0;
      for (let index = 0; index < length; index += 1) {
        const sec = index / SR;
        phase += pitch(note.midi + 7 * Math.exp(-sec / 0.008) + shake[index]!) / SR;
        const wave = Math.sin(2 * Math.PI * phase);
        const rise = Math.min(1, sec / 0.004);
        const fall = sec <= heldSec ? 1 : Math.max(0, 1 - (sec - heldSec) / 0.028);
        out[index] = (Math.tanh(wave * 1.5) / Math.tanh(1.5)) * rise * fall * fall * (3 - 2 * fall);
      }
      const clean = lowpass(out, 170, 12);
      return { left: clean, right: clean.slice() };
    },
  );

export const renderStab = (list: readonly Note[]): Stereo =>
  placeNotes(
    list,
    0.16,
    (note) => (note.step >= 960 && note.step < 1088 ? "lifted" : "stab"),
    (note, heldSec, length) => {
      const lifted = note.step >= 960 && note.step < 1088;
      const saw = unison(SAW, pitch(note.midi), length, { voices: 6, cents: 13, spread: 1, seed: "stab" + String(note.midi) });
      const cutoff = line(length, (sec) => (lifted ? 1600 + 8000 * Math.exp(-sec / 0.11) : 700 + 5200 * Math.exp(-sec / 0.075)));
      const filtered = ladder(saw, cutoff, { resonance: 0.22, drive: 1.2 });
      return scale(scale(highpass(filtered, 210, 12), gateShape(length, heldSec, 0.002, 0.15)), lifted ? 10 ** (7 / 20) : 1);
    },
  );

export const renderPad = (list: readonly Note[], openHz: (step: number) => number): Stereo =>
  placeNotes(
    list,
    0.28,
    (note) => "pad" + openHz(note.step).toFixed(0),
    (note, heldSec, length) => {
      const saw = unison(SAW, pitch(note.midi), length, { voices: 7, cents: 11, spread: 1, seed: "pad" + String(note.midi) });
      const top = openHz(note.step);
      const filtered = lowpass(saw, line(length, (sec) => top * (0.55 + 0.45 * smooth(sec / 0.5))), 24);
      return scale(highpass(filtered, note.step >= 1984 ? 330 : 190, 12), gateShape(length, heldSec, 0.03, 0.26));
    },
  );

export const polishBass = (audio: Stereo): Stereo =>
  compress(eq(audio, [{ kind: "bell", hz: 185, db: -3.5, q: 0.7 }, { kind: "bell", hz: 1500, db: 2, q: 0.6 }]), { thresholdDb: -10, ratio: 2, attackMs: 8, releaseMs: 80 });

export const thicken = (audio: Stereo): Stereo => width(chorus(audio, { depthMs: 2.2, rateHz: 0.42, mix: 0.24 }), 1.12);
