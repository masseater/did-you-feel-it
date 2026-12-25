import { ask, at, byTime, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { beds, chordAt, HEADS, loosening, outsideHoles, REVEAL, WINDOW, type Bed } from "./form.ts";
import { BARS_PER_PULSE, CHORDS, type ChordName } from "./theory.ts";

const LONG = 8;

const ramp = (bar: number, from: number, to: number, low: number, high: number): number =>
  low + (high - low) * Math.min(1, Math.max(0, (bar - from) / (to - from)));

const settling = (list: readonly Note[]): Note[] => list.map((note) => (note.len >= LONG ? { ...note, tag: "settle" } : note));

const line = (bar: number, text: string, vel: number, tag: string): Note[] => settling(notes(text, { bar, res: 2, vel, tag }));

const phrase = (bar: number, parts: readonly string[], vel: number, tag = "hook"): Note[] =>
  parts.flatMap((text, index) => line(bar + index * 2, text, vel, tag));

const DARK = [
  "D3 - - ~A4 - - - ~C5 | ~A4 - - ~G4 - ~Eb4 - .",
  "Eb3 - - ~Bb4 - - - ~D5 | ~Bb4 - - ~A4 - ~G4 - .",
  "G3 - - ~D5 - - - ~G5 | ~D5 - - ~C5 - ~G4 - .",
  "Eb3 - - ~Bb4 - - - ~A4 | ~G4 - - ~Eb4 - ~D4 - .",
] as const;

const DARK_LIFTED = [
  "G3 - - ~D5 - - - ~C5 | ~D5 - - ~C5 - ~G4 - .",
  "C4 - - ~G5 - - - ~A5 | ~G5 - - ~D5 - ~C5 - .",
  "D3 - - ~A4 - - - ~C5 | ~D5 - - ~C5 - ~A4 - .",
  "Eb3 - - ~Bb4 - - - ~D5 | ~C5 - - ~Bb4 - ~G4 - .",
] as const;

const TOLD = [
  "D3 - - ~A4 - - - ~C5 | ~A4 - - ~G4 - ~F4 - .",
  "Eb3 - - ~Bb4 - - - ~D5 | ~Bb4 - - ~G4 - ~F4 - .",
  "F3 - - ~C5 - - - ~D5 | ~C5 - - ~A4 - ~G4 - .",
  "Eb3 - - ~Bb4 - - - ~A4 | ~G4 - - ~Eb4 - ~D4 - .",
] as const;

const TOLD_LIFTED = [
  "F3 - - ~C5 - - - ~D5 | ~F5 - - ~D5 - ~C5 - .",
  "G3 - - ~D5 - - - ~F5 | ~G5 - - ~F5 - ~D5 - .",
  "D3 - - ~A4 - - - ~F5 | ~A5 - - ~G5 - ~F5 - .",
  "Eb3 - - ~Bb4 - - - ~G5 | ~F5 - - ~D5 - ~Bb4 - .",
] as const;

export const hook: Note[] = byTime(
  phrase(24, DARK, 0.75),
  phrase(34, [DARK[3]], 0.55),
  phrase(40, DARK, 0.9),
  phrase(48, DARK_LIFTED.slice(0, 3), 1),
  phrase(80, DARK, 0.95),
  phrase(88, [DARK[0], DARK[1], DARK[2]], 1),
  outsideHoles(phrase(96, DARK_LIFTED, 1)),
  phrase(104, DARK_LIFTED, 1),
  phrase(112, [DARK[0], DARK[1]], 0.8),
  phrase(168, TOLD, 1),
  phrase(184, TOLD.slice(0, 3), 1),
  outsideHoles(phrase(192, TOLD_LIFTED, 1)),
  phrase(200, TOLD_LIFTED, 1),
  phrase(216, TOLD_LIFTED.slice(0, 3), 1),
  phrase(232, [TOLD[0]], 0.7),
  phrase(236, [TOLD[3]], 0.6),
);

export const calls: Note[] = byTime(
  line(9, "D3 - - - ~A4 - - - | - - - - - - . .", 0.5, "call"),
  line(13, "D3 - - - ~A4 - - - | - - ~C5 - ~A4 - - - | - - . . . . . .", 0.7, "call"),
  line(66, "D3 - - ~A4 - - - ~C5 | ~A4 - - - - . . .", 0.75, "call"),
  line(74, "D3 - - ~A4 - - - ~C5 | ~D5 - - ~C5 - ~A4 - .", 0.8, "call"),
  line(120, "D3 - - - ~A4 - - - | - - - - - - . .", 0.6, "call"),
  line(228, "Eb3 - - - ~Bb4 - - - | - - - - - - . .", 0.6, "call"),
  line(242, "D3 - - - ~A4 - - - | - - - - - - . .", 0.55, "call"),
);

const CREST_DARK = [
  "G5 - - - - - - - | - - ~A5 - ~D5 - - .",
  "G5 - - - - - ~C6 - | - - - - ~A5 - ~G5 .",
  "A5 - - - - - - - | - - ~G5 - ~D5 - - .",
  "Bb5 - - - - - - - | ~A5 - - - ~G5 - - .",
  "D6 - - - - - - - | - - ~C6 - ~A5 - - .",
  "G5 - - - - - ~D6 - | - - - - ~C6 - ~G5 .",
  "A5 - - - - - ~C6 - | - - - - ~A5 - ~G5 .",
  "Bb5 - - - - - - - | ~A5 - - - ~G5 - - .",
] as const;

const CREST_TOLD = [
  "F5 - - - - - - - | - - ~D5 - ~C5 - - .",
  "G5 - - - - - ~C6 - | - - - - ~Bb5 - ~G5 .",
  "A5 - - - - - ~D6 - | - - - - ~C6 - ~A5 .",
  "G5 - - - - - - - | ~F5 - - - ~D5 - - .",
  "D6 - - - - - - - | - - ~C6 - ~Bb5 - - .",
  "C6 - - - - - ~D6 - | - - - - ~C6 - ~G5 .",
  "F6 - - - - - ~D6 - | - - - - ~C6 - ~A5 .",
  "G5 - - - - - - - | ~F5 - - - ~D5 - - .",
] as const;

const LAST_HIGH = [
  "D6 - - ~F6 - - - - | - - ~D6 - ~F6 - - .",
  "G6 - - - - - ~F6 - | - - ~D6 - ~F6 - - .",
  "G6 - ~A6 - - - ~G6 - | ~F6 - - - - - - .",
  "G5 - - - - - - - | - - - - - - - .",
] as const;

const LAST_LOW = [
  "D6 - - - - ~C6 - - | - ~Bb5 - - - ~A5 - -",
  "- ~G5 - - - - ~F5 - | - - - - ~Eb5 ~D5 - -",
  "- ~C5 - - - ~A4 - - | - ~G4 - - ~F4 - - .",
  "Bb4 - - - - - - - | - - - - - - - .",
] as const;

const crestAt = (bar: number, parts: readonly string[], vel: number): Note[] => {
  const list = phrase(bar, parts, vel, "crest");
  if (!HEADS.includes(bar as 64)) return list;
  return list.flatMap((note) => (note.step === at(bar) ? [{ ...note, step: note.step + 4, len: note.len - 4 }] : [note]));
};

export const crest: Note[] = byTime(
  crestAt(96, CREST_DARK, 0.85),
  crestAt(192, CREST_TOLD, 0.95),
  phrase(216, LAST_HIGH, 1, "crest"),
);

export const harmony: Note[] = byTime(line(216, LAST_LOW.slice(0, 3).join(" | "), 1, "crest"), line(222, LAST_LOW[3], 0.9, "crest"));

export const solo: Note[] = byTime(
  line(135, ". . . . Bb3 - ~C4 -", 0.55, "solo"),
  line(136, "~D4 - - - - - ~G4 ~A4 | ~C5 - - - - - ~A4 - | ~G4 - - - ~Eb4 - - - | ~D4 - - - - - . .", 0.8, "solo"),
  line(140, "G4 - - - - - ~A4 ~C5 | ~D5 - - - - - - - | ~C5 - - - ~A4 - ~G4 - | ~A4 - - - ~Bb4 - - .", 0.88, "solo"),
  line(144, "C4 - - - ~G5 - - - | - - - - - - ~D5 - | ~C5 - - - - - ~D5 - | ~Eb5 - - - ~D5 - ~C5 .", 1, "solo"),
  line(148, "A4 - - - - - - - | ~G4 - - - ~Eb4 - - - | - - - - - - - - | ~F4 - - - - - - .", 0.8, "solo"),
);

const questions = [ask(at(6), 62, { vel: 0.55, hold: 5 }), ask(at(129), 62, { vel: 0.8, hold: 6 }), ask(at(214), 62, { vel: 0.9, hold: 3 }), ask(at(250), 62, { vel: 0.8, hold: 7 })];
export const question: Note[] = questions.flatMap((item) => item.notes);
export const answers: Hit[] = questions.map((item) => item.stroke);

const RIFF: Partial<Record<ChordName, readonly [string, string]>> = {
  D: ["D4 . . A5 . . D4 . A5 . . G5 . . F5 .", "D4 . . G5 . . D4 . F5 . . G5 . . C6 ."],
  Eb: ["Eb4 . . Bb5 . . Eb4 . Bb5 . . C6 . . Bb5 .", "Eb4 . . G5 . . Eb4 . F5 . . G5 . . F5 ."],
  F: ["F4 . . C6 . . F4 . C6 . . A5 . . G5 .", "F4 . . C6 . . F4 . D6 . . C6 . . A5 ."],
};

const riffFor = (from: number, to: number): Note[] => {
  const out: Note[] = [];
  for (let bar = from; bar < to; bar += 1) {
    const shape = RIFF[chordAt(bar) ?? "D"]!;
    out.push(
      ...notes(shape[(bar - from) % 2]!, { bar, tag: "riff" }).map((note, index) => ({
        ...note,
        len: 1.5,
        vel: note.vel * (index % 3 === 0 ? 1 : 0.82),
      })),
    );
  }
  return out;
};

export const riff: Note[] = byTime(outsideHoles(riffFor(160, 168)), riffFor(176, 184));

const PARTING = [
  "D4 . . A5 . . D4 . A5 . . D5 . . C5 .",
  "A3 . . D5 . . A3 . C5 . . D5 . . G5 .",
  "Bb3 . . F5 . . Bb3 . F5 . . G5 . . F5 .",
  "Bb3 . . D5 . . Bb3 . C5 . D5 . F5 . Bb5 .",
  "C5 . . F6 . . C5 . F6 . . D6 . . D6 .",
  "C5 . . F6 . . C5 . G6 . . F6 . . D6 .",
  "Bb4 . . F6 . . Bb4 . F6 . . G6 . . F6 .",
  "Bb4 . . D6 . . Bb4 . C6 . D6 . F6 . G6 .",
] as const;

const ANSWERS = [
  "D3 - - ~D4 - - ~A4 - ~C5 - - ~D5 - - ~F5 - | - - ~G5 - - - - - ~A5 - - - - ~G5 ~F5 ~D5",
  "Eb3 - - ~Eb4 - - ~Bb4 - ~D5 - - ~Eb5 - - ~G5 - | - - ~Bb5 - - - - - ~C6 - - - - ~Bb5 ~G5 ~F5",
  "F3 - - ~F4 - - ~C5 - ~D5 - - ~F5 - - ~G5 - | - - ~A5 - - - - - ~C6 - - ~D6 - - . .",
] as const;

export const parting: Note[] = PARTING.flatMap((text, index) =>
  notes(text, { bar: 176 + index, tag: "riff" }).map((note, place) => ({
    ...note,
    len: 1.5,
    vel: ramp(index, 0, 7, 0.72, 0.95) * (place % 3 === 0 ? 1 : 0.86),
  })),
);

export const answering: Note[] = ANSWERS.flatMap((text, index) => settling(notes(text, { bar: 184 + index * 2, tag: "hook" })));

export const second: Note[] = byTime(parting, answering);

const ARP_STEPS = [0, 3, 5, 7, 10, 12, 14, 17] as const;
const ARP_TONES = [2, 0, 3, 1, 4, 2, 5, 3] as const;
const ARP_ACCENT = [1, 0.62, 0.78, 0.58, 0.9, 0.66, 0.84, 0.6] as const;
const ARP_ORDER = [0, 4, 2, 6, 5, 1, 7, 3] as const;
const ARP_DARK = [67, 72, 74, 79, 84, 86] as const;
const ARP_TOLD = [72, 74, 77, 79, 84, 89] as const;

const arpFor = (from: number, to: number, density: (bar: number) => number, vel: (bar: number) => number): Note[] => {
  const out: Note[] = [];
  for (let turn = Math.floor(at(from) / BARS_PER_PULSE); turn * BARS_PER_PULSE < at(to); turn += 1) {
    ARP_STEPS.forEach((offset, index) => {
      const step = turn * BARS_PER_PULSE + offset;
      if (step < at(from) || step >= at(to)) return;
      const bar = Math.floor(step / 16);
      if (loosening(bar)) return;
      if (!ARP_ORDER.slice(0, Math.round(density(bar))).includes(index as 0)) return;
      const pool = bar < REVEAL ? ARP_DARK : ARP_TOLD;
      out.push({ step, len: 1, midi: pool[ARP_TONES[index]!]!, vel: ARP_ACCENT[index]! * vel(bar), tag: "arp" });
    });
  }
  return out;
};

export const arpHeld: Note[] = outsideHoles(
  byTime(
    arpFor(19, 56, (bar) => ramp(bar, 19, 48, 2, 8), (bar) => ramp(bar, 19, 48, 0.55, 0.9)),
    arpFor(56, 61, () => 8, (bar) => ramp(bar, 56, 61, 0.85, 0.5)),
    arpFor(64, 96, (bar) => (bar < 72 ? 4 : bar < 80 ? 5 : 7), () => 0.8),
    arpFor(96, 127, (bar) => (bar < 112 ? 8 : ramp(bar, 112, 126, 8, 2)), (bar) => (bar < 112 ? 0.85 : ramp(bar, 112, 127, 0.8, 0.45))),
    arpFor(136, 147, (bar) => ramp(bar, 136, 146, 1, 5), (bar) => ramp(bar, 136, 146, 0.4, 0.7)),
    arpFor(168, 176, () => 5, () => 0.7),
    arpFor(184, 224, (bar) => (bar < 192 ? 6 : 8), (bar) => (bar < 192 ? 0.75 : 0.85)),
    arpFor(224, 249, (bar) => ramp(bar, 224, 248, 8, 1), (bar) => ramp(bar, 224, 248, 0.8, 0.35)),
  ),
);

export const arpRise: Note[] = byTime(
  arpFor(176, 184, (bar) => ramp(bar, 176, 183, 2, 8), (bar) => ramp(bar, 176, 183, 0.6, 0.85)),
  arpFor(184, 190, () => 8, () => 0.85).filter(({ step }) => !arpHeld.some((held) => held.step === step)),
);

export const arp: Note[] = byTime(arpHeld, arpRise);

const padSpans = [
  [19, 22],
  [40, 61],
  [68, 126],
  [133, 151],
  [152, 159],
  [168, WINDOW.from],
  [WINDOW.to, 246],
] as const;

export type Moved = { step: number; midi: number };
export type PadVoice = { step: number; len: number; midi: number; moved?: Moved; chord: ChordName };

const TURNS: Partial<Record<number, number>> = { 2: 24, 4: 56, 7: 88 };

const voicesOf = (bed: Bed): PadVoice[] => {
  const chord = CHORDS[bed.chord];
  const step = at(bed.bar);
  const len = bed.bars * 16 - 0.5;
  const voice = (midi: number, moved?: Moved): PadVoice => ({ step, len, midi, chord: bed.chord, ...(moved === undefined ? {} : { moved }) });
  const still = [voice(chord.root), voice(chord.fifth)];
  if (bed.chord === "D") return [...still, voice(chord.fifth + 12)];
  if (bed.chord === "Eb" && bed.bar < REVEAL) return [...still, voice(chord.fifth - 12)];
  const turn = bed.bar === 144 ? 48 : TURNS[bed.bars];
  if (turn === undefined) return [...still, voice(chord.ninth)];
  return [...still, voice(chord.ninth, { step: step + turn, midi: chord.third })];
};

export const padVoices: PadVoice[] = padSpans.flatMap(([from, to]) => {
  const list = from === 152 ? [{ bar: 152, bars: 7, chord: "Eb" } as const] : beds(from, to);
  return list.flatMap(voicesOf);
});

export const pads: Note[] = padVoices.flatMap((voice): Note[] => {
  const shared = { vel: 0.8, tag: voice.chord };
  if (voice.moved === undefined) return [{ step: voice.step, len: voice.len, midi: voice.midi, ...shared }];
  return [
    { step: voice.step, len: voice.moved.step - voice.step, midi: voice.midi, ...shared },
    { step: voice.moved.step, len: voice.step + voice.len - voice.moved.step, midi: voice.moved.midi, glide: true, vel: 0.8, tag: "third" },
  ];
});
