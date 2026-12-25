import {
  adsr,
  automate,
  at,
  bend,
  byTime,
  clip,
  curve,
  drive,
  eq,
  highpass,
  hz,
  ladder,
  lfo,
  lowpass,
  midi,
  notes,
  oscillate,
  play,
  SAW,
  scale,
  settled,
  sine,
  SQUARE,
  sum,
  svf,
  toStereo,
  TRIANGLE,
  unison,
  width,
  type Note,
  type Part,
} from "../../../../common/src/index.ts";
import { barOf, CHANT, DROP1, DROP2, DROP3, FILL_RESTS, HUSHED, isWeekend, LANDING, LAST, ROLL1, SILENCE, STEPS, STOP, STROLL_RESTS, VERSE2, WEEK1, WEEK2 } from "../form.ts";
import { chordAt } from "../harmony.ts";
import { everyBar, holed, rested } from "../tools.ts";

const played = (bars: readonly number[], vel = 1): Note[] =>
  bars.flatMap((bar) => {
    const { sub } = chordAt(bar);
    return sub === "" ? [] : notes(sub, { bar, vel });
  });

const settling = (events: readonly Note[], ends: (bar: number) => boolean): Note[] => {
  const last = new Map<number, number>();
  for (const note of events) if (ends(barOf(note.step))) last.set(barOf(note.step), Math.max(last.get(barOf(note.step)) ?? 0, note.step));
  return events.map((note) => (last.get(barOf(note.step)) === note.step ? { ...note, tag: "settle" } : note));
};

const streetNotes = settling(rested(played([...everyBar(7, STOP), LAST, LAST + 1, LAST + 2]), STROLL_RESTS), (bar) => bar % 7 === 5 || bar === LAST + 2);

const chorusBars = [...everyBar(DROP1, ROLL1), ...everyBar(DROP2, DROP2 + 16)];
const chorusNotes = holed(
  settling(rested(played(chorusBars), FILL_RESTS), (bar) => (bar - (bar < DROP2 ? DROP1 : DROP2)) % 4 === 3),
  HUSHED,
);
const rollNotes = settling(rested(played(everyBar(ROLL1, ROLL1 + 14)), FILL_RESTS), (bar) => (bar - ROLL1) % 4 === 3);
const weekdays = [...everyBar(WEEK1, WEEK1 + 5), ...everyBar(WEEK2, WEEK2 + 5)];
const engineNotes = holed(
  settling(rested(played([...everyBar(DROP3, DROP3 + 16), ...weekdays]), [...FILL_RESTS, LANDING]), (bar) => (bar < CHANT ? (bar - DROP3) % 4 === 3 : bar % 7 === 4)),
  HUSHED,
);

const riffLow = (bar: number, vel: number): Note[] => {
  const friday = bar % 7 === 4;
  const tone = (step: number, len: number, name: string, by = 1): Note => ({ step: at(bar, step), len, midi: midi(name), vel: vel * by });
  return [
    ...[0, 2, 4, 6, 8].map((step) => tone(step, 1.5, "Bb3", step === 0 ? 1 : 0.86)),
    tone(10, friday ? 1.75 : 2.5, "Eb4"),
    friday ? tone(12, 3, "D4") : tone(13, 2.5, "C4"),
  ];
};
const unisonNotes = rested(holed(weekdays.flatMap((bar) => riffLow(bar, 1)), HUSHED), FILL_RESTS);

const roomNotes = settling(rested(played(everyBar(VERSE2, VERSE2 + 16), 0.9), FILL_RESTS), (bar) => (bar - VERSE2) % 2 === 1);
const climbNotes = played(everyBar(STEPS, SILENCE), 0.9);
const chantNotes: Note[] = everyBar(CHANT, CHANT + 3).flatMap((bar) => notes("Eb1 - - - - - - - Bb1 - - - - - - .", { bar, vel: 0.34 + (bar - CHANT) * 0.08 }));

const deep = byTime(chorusNotes, rollNotes, engineNotes, climbNotes, chantNotes);

const isLong = (note: Note): boolean => note.len >= 4;
const tuned = (note: Note, frequency: number, length: number): number | Float32Array =>
  note.tag === "settle" ? settled(frequency, length, { depth: 0.55 }) : frequency;

export const bass: Record<string, Part> = {
  "street-bass": {
    stem: "bass",
    kind: "note",
    events: streetNotes,
    render: ({ grid }) =>
      play(grid, streetNotes, 0.09, ({ note, frequency, heldSec, length }) => {
        const quiet = isWeekend(barOf(note.step));
        const pitch = tuned(note, frequency, length);
        const body = sine(pitch, length);
        const wood = lowpass(
          oscillate(TRIANGLE, bend(pitch, 12), length),
          curve([[0, quiet ? 420 : 1200], [0.14, 420, -2], [heldSec + 0.1, 260]], length),
          24,
        );
        const mixed = drive(sum(toStereo(scale(body, 0.95)), toStereo(scale(wood, quiet ? 0.18 : 0.46))), {
          shape: "tube",
          gainDb: quiet ? 1 : 5,
          trimDb: quiet ? 0 : -3,
        });
        return scale(mixed, adsr({ attack: quiet ? 0.03 : 0.004, decay: 0.35, sustain: quiet ? 0.7 : 0.62, release: 0.07 }, heldSec, length));
      }),
  },
  sub: {
    stem: "sub",
    kind: "note",
    events: deep,
    render: ({ grid }) => {
      const rise = automate(grid, [
        [at(STEPS) - 1, 1],
        [at(STEPS), 0.28],
        [at(SILENCE - 1), 0.6],
        [at(SILENCE), 1],
      ]);
      const line = play(grid, deep, 0.05, ({ note, frequency, heldSec, length }) =>
        scale(sine(tuned(note, frequency, length), length), adsr({ attack: 0.005, decay: 0.2, sustain: 0.92, release: 0.04 }, heldSec, length)),
      );
      return toStereo(lowpass(drive(scale(line, rise), { shape: "tanh", gainDb: 4, trimDb: -2.4 }), 190, 24));
    },
  },
  "room-bass": {
    stem: "bass",
    kind: "note",
    events: roomNotes,
    render: ({ grid }) =>
      play(grid, roomNotes, 0.2, ({ note, frequency, heldSec, length }) => {
        const pitch = tuned(note, frequency, length);
        const warm = lowpass(oscillate(TRIANGLE, bend(pitch, 12), length), curve([[0, 620], [0.3, 300, -2], [heldSec + 0.2, 220]], length), 24);
        return scale(sum(toStereo(scale(sine(pitch, length), 0.5)), toStereo(scale(warm, 0.4))), adsr({ attack: 0.014, decay: 0.5, sustain: 0.75, release: 0.16 }, heldSec, length));
      }),
  },
  reese: {
    stem: "reese",
    kind: "note",
    sounding: 12,
    events: chorusNotes,
    render: ({ grid }) => {
      const raw = play(grid, chorusNotes, 0.06, ({ note, frequency, heldSec, length, index }) => {
        const again = barOf(note.step) >= DROP2;
        const pitch = tuned(note, frequency, length);
        const tone = unison(SAW, bend(pitch, 12), length, { voices: 6, cents: again ? 22 : 17, spread: 0.9, seed: "reese" + String(index) });
        const open = (isLong(note) ? 1 : 0.72) * (again ? 1.5 : 1);
        const cut = curve([[0, 420 * open], [Math.min(0.12, heldSec * 0.5), 980 * open, 1], [heldSec + 0.06, 460 * open]], length);
        const shaped = ladder(tone, cut, { resonance: again ? 0.24 : 0.16, drive: 1.3 });
        return scale(shaped, adsr({ attack: 0.008, decay: 0.3, sustain: 0.8, release: 0.045 }, heldSec, length));
      });
      return width(highpass(drive(raw, { shape: "soft", gainDb: 5, trimDb: -4 }), 120, 24), 1.25);
    },
  },
  "riff-bass": {
    stem: "reese",
    kind: "note",
    sounding: 12,
    events: rollNotes,
    render: ({ grid }) => {
      const raw = play(grid, rollNotes, 0.07, ({ note, frequency, heldSec, length, index }) => {
        const later = barOf(note.step) >= ROLL1 + 8;
        const pitch = tuned(note, frequency, length);
        const tone = sum(
          unison(SAW, bend(pitch, 12), length, { voices: 4, cents: 21, spread: 0.8, seed: "riff" + String(index) }),
          scale(toStereo(oscillate(SAW, bend(pitch, 24), length)), later ? 0.5 : 0.28),
        );
        const accent = isLong(note) || note.len === 3 ? 1.25 : 1;
        const top = (later ? 2300 : 1500) * accent;
        const cut = curve([[0, top], [Math.min(0.11, heldSec), 430, -3], [heldSec + 0.07, 300]], length);
        const shaped = ladder(tone, cut, { resonance: 0.34, drive: 1.6 });
        const body = svf(tone, "band", hz(note.midi + 24) * 2, 1.4);
        return scale(sum(shaped, scale(body, 0.18)), adsr({ attack: 0.003, decay: 0.16, sustain: 0.55, release: 0.05 }, heldSec, length));
      });
      const moving = lfo(0.18, grid.length, { shape: "sine", low: 0.92, high: 1.08 });
      return width(scale(highpass(drive(raw, { shape: "tube", gainDb: 8, trimDb: -6 }), 120, 24), moving), 1.2);
    },
  },
  engine: {
    stem: "engine",
    kind: "note",
    sounding: 12,
    events: engineNotes,
    render: ({ grid }) => {
      const raw = play(grid, engineNotes, 0.05, ({ note, frequency, heldSec, length, index }) => {
        const pitch = tuned(note, frequency, length);
        const saws = unison(SAW, bend(pitch, 12), length, { voices: 7, cents: 26, spread: 0.9, seed: "engine" + String(index) });
        const square = toStereo(oscillate(SQUARE, bend(pitch, 12.06), length, { phase: 0.25 }));
        const mixed = drive(sum(saws, scale(square, 0.3)), { shape: "fold", gainDb: 5, trimDb: -4, mix: 0.55 });
        const accent = note.len >= 2 ? 1.35 : 1;
        const cut = curve([[0, 2600 * accent], [0.05, 1500 * accent, -2], [Math.max(0.09, heldSec), 620, -1], [heldSec + 0.05, 400]], length);
        const shaped = ladder(mixed, cut, { resonance: 0.28, drive: 1.8 });
        const mouth = svf(mixed, "band", curve([[0, 900], [Math.max(0.1, heldSec), 1700, 1], [heldSec + 0.05, 1500]], length), 2.2);
        return scale(sum(shaped, scale(mouth, 0.3)), adsr({ attack: 0.003, decay: 0.2, sustain: 0.7, release: 0.035 }, heldSec, length));
      });
      const hot = drive(highpass(raw, 118, 24), { shape: "tanh", gainDb: 9, trimDb: -8 });
      return width(clip(eq(hot, [{ kind: "bell", hz: 240, db: 1.5, q: 0.9 }, { kind: "bell", hz: 2400, db: -2, q: 1.2 }]), { ceilingDb: -2, softness: 0.5 }), 1.25);
    },
  },
  "engine-riff": {
    stem: "engine",
    kind: "note",
    events: unisonNotes,
    render: ({ grid }) => {
      const raw = play(grid, unisonNotes, 0.05, ({ frequency, heldSec, length, index }) => {
        const saws = unison(SAW, frequency, length, { voices: 6, cents: 20, spread: 1, seed: "unison" + String(index) });
        const cut = curve([[0, 3400], [0.07, 1900, -2], [heldSec + 0.05, 900]], length);
        return scale(ladder(saws, cut, { resonance: 0.3, drive: 1.5 }), adsr({ attack: 0.003, decay: 0.14, sustain: 0.6, release: 0.04 }, heldSec, length));
      });
      return width(highpass(drive(raw, { shape: "tube", gainDb: 8, trimDb: -7 }), 170, 24), 1.4);
    },
  },
};
