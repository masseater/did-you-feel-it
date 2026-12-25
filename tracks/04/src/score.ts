import { ask, at, barsOf, breakHits, byTime, createGrid, findBreaks, hits, humanize, knockAt, loosen, midi, notes, repeat, swing, within, type Break, type Hit, type Note } from "../../../common/src/index.ts";
import { BPM, CHORD_END, chordAt, chords, plan, slips, TAIL, voiceLines, type Chord, type Line } from "./harmony.ts";

export const TRACK = 4;
export const grid = createGrid(BPM, barsOf(plan), TAIL);

export const DROWSING = 16;
export const DROP1 = 32;
export const STRAIN = 64;
export const TREMOR = 80;
export const DROP2 = 112;
export const ASCENT = 144;
export const WAKING = 176;
export const END = 192;

export const DROPS = [DROP1, DROP2] as const;
export const HEADS = [DROP1, 48, DROP2, 128, ASCENT, 160] as const;
export const THIN = 136;
const HOLE = { from: 1.5, until: 4 } as const;

type Loosening = { bar: number; unit: number; vel: number };

const LOOSENINGS: readonly Loosening[] = [
  { bar: 30, unit: 1, vel: 0.8 },
  { bar: 40, unit: 0.5, vel: 0.8 },
  { bar: 48, unit: 1, vel: 0.9 },
  { bar: 64, unit: 1, vel: 0.9 },
  { bar: 80, unit: 2, vel: 1 },
  { bar: 110, unit: 2, vel: 0.85 },
  { bar: 120, unit: 0.5, vel: 0.85 },
  { bar: 128, unit: 1, vel: 0.95 },
  { bar: 144, unit: 1, vel: 0.95 },
  { bar: 160, unit: 1, vel: 0.95 },
  { bar: 176, unit: 1, vel: 0.95 },
  { bar: 184, unit: 2, vel: 1 },
];

type Timed = { step: number };

const loosening = (step: number): boolean => LOOSENINGS.some(({ bar, unit }) => step >= at(bar) - 16 * unit && step < at(bar));
const inHole = (step: number): boolean => HEADS.some((bar) => step >= at(bar, HOLE.from - 0.6) && step < at(bar, HOLE.until));
const upTo = <T extends Timed>(events: readonly T[], bar: number, step = 0): T[] => events.filter((event) => event.step < at(bar, step));
const thinned = <T extends Timed>(events: readonly T[]): T[] => events.filter(({ step }) => step < at(THIN) || step >= at(ASCENT));
const beaten = <T extends Timed>(events: readonly T[]): T[] => events.filter(({ step }) => !loosening(step) && !inHole(step));

const holed = <T extends Note>(events: readonly T[]): T[] =>
  events.flatMap((note) => {
    const bar = HEADS.find((head) => note.step < at(head, HOLE.until) && note.step + note.len > at(head, HOLE.from));
    if (bar === undefined) return [note];
    const end = note.step + note.len;
    const first = note.step < at(bar, HOLE.from) ? [{ ...note, len: at(bar, HOLE.from) - note.step }] : [];
    const second = end - at(bar, HOLE.until) >= 1 ? [{ ...note, step: at(bar, HOLE.until), len: end - at(bar, HOLE.until), glide: false }] : [];
    return [...first, ...second];
  });

export const tide = (step: number): number => {
  const day = ((step % 16) + 16) % 16;
  return 0.78 * Math.cos((2 * Math.PI * (day - 3)) / 8) + 0.22 * Math.cos((2 * Math.PI * (day - 3)) / 16);
};

const tidal = <T extends Timed & { vel: number }>(events: readonly T[], depth: number): T[] =>
  events.map((event) => ({ ...event, vel: Math.min(1, event.vel * (1 + depth * tide(event.step))) }));

const PHRASE = "Eb5 - - C5 - - F5 - | Eb5 - - C5 - - - - | Eb5 - - C5 - - G4 - | Bb4 - - C5 - - - - |";
const HOOK_A = PHRASE + "Eb5 - - C5 - - F5 - | G5 - - Eb5 - - - - | F5 - - Eb5 - - C5 - | Bb4 - - - - - . .";
const HOOK_B = PHRASE + "Eb5 - - C5 - - F5 - | G5 - - Ab5 - - - - | F5 - - Eb5 - - C5 - | Eb5 - - - - - . .";
const HOOK_STRAIN = PHRASE + "Eb5 - - C5 - - F5 - | G5 - - A5 - - - - | F5 - - Eb5 - - C5 - | Bb4 - - - - - . .";
const LAST = "Eb5 - - C5 - - F5 - | Eb5 - - C5 - - - -";
const SOLO =
  ". . E5 - ~F#5 - - - | - - ~E5 - ~C#5 - ~B4 - | ~C#5 - - - - - ~B4 - | ~C#5 - ~E5 - ~F#5 - - - | ~G#5 - - - - - - - | - - - ~A5 - - - .";
const COUNTER =
  "C5 - - - - - - - | - - - - ~Bb4 - ~Ab4 - | Bb4 - - - - - - - | - - - - ~G4 - - - | Bb4 - - - ~C5 - - - | ~Eb5 - - - - - - - | ~F5 - - - - - - - | ~Eb5 - - - ~C5 - - .";
const LICKS =
  ". . . . . . . . | . . . . . . . . | . . . . . . C5 - | ~Eb5 - - - F5 - ~Eb5 - | C5 - - - - - . . | . . . . . . . . | . . . . . . F5 - | ~Eb5 - ~C5 - ~Bb4 - - -";

const hook = (pattern: string, bar: number, transpose = 0): Note[] => notes(pattern, { bar, res: 2, transpose, gate: 0.97 });

const dream = notes(
  [
    "G5 - - E5 - - A5 - G5 - - E5 - - - .",
    "G5 - - E5 - - D5 - C5 - - - - - - .",
    "G5 - - E5 - - A5 - G5 - - E5 - - - .",
    "G5 - - E5 - - Bb4 - C5 - - . B4 - - .",
    "D5 - - E5 - - G5 - A5 - - G5 - - E5 .",
    "D5 - - E5 - - G5 - A5 - - - - - - .",
    "B5 - - A5 - - E5 - - - - - - - - .",
  ].join(" "),
  { bar: 82, res: 4, gate: 0.97 },
);

const LONG = 8;
const settling = <T extends Note>(events: readonly T[]): T[] =>
  events.map((note) => (note.tag === undefined && note.len >= LONG ? { ...note, tag: "settle" } : note));

const accented = (events: readonly Note[]): Note[] => events.map((note) => ({ ...note, vel: note.step % 16 === 0 ? 0.95 : 0.8 }));

const up = (events: readonly Note[]): Note[] => events.map((note) => ({ ...note, midi: note.midi + 12 }));

export const box: Note[] = holed(
  settling(
    accented(
      byTime(
        hook(HOOK_A, 0),
        upTo(hook(HOOK_B, 8), 15),
        within(hook(PHRASE, 16), 18, 20),
        within(hook(HOOK_A, 16), 22, 24),
        upTo(hook(HOOK_B, 24), 30),
        hook(HOOK_A, 32),
        hook(HOOK_B, 40),
        up(hook(HOOK_A, 56)),
        hook(PHRASE, 64),
        hook(HOOK_STRAIN, 72),
        within(dream, 82, 98),
        hook(HOOK_A, 112, 1),
        hook(HOOK_B, 120, 1),
        within(hook(PHRASE, 128, 1), 130, 132),
        within(hook(HOOK_A, 128, 1), 134, 136),
        hook(HOOK_A, 144, 1),
        hook(HOOK_B, 152, 1),
        up(hook(HOOK_A, 160, 1)),
        up(hook(HOOK_B, 168, 1)),
        hook(HOOK_A, 176, 1),
        hook(LAST, 188),
      ),
    ),
  ),
);

const legato = (events: readonly Note[]): Note[] =>
  events.map((note, index) => {
    const before = events[index - 1];
    return before !== undefined && note.step - (before.step + before.len) < 1.5 ? { ...note, glide: true } : note;
  });

export const steelLead: Note[] = holed(
  settling(
    byTime(
      hook(COUNTER, 16),
      legato(hook(HOOK_A, 32)),
      legato(hook(HOOK_B, 40)),
      hook(LICKS, 48),
      hook(COUNTER, 56),
      legato(hook(HOOK_STRAIN, 72)),
      legato(within(dream, 98, 110)),
      legato(hook(HOOK_B, 120, 1)),
      hook(COUNTER, 128, 1),
      hook(SOLO, THIN).map((note) => ({ ...note, vel: 1 })),
      legato(hook(HOOK_A, 144, 1)),
      legato(hook(HOOK_B, 152, 1)),
      hook(COUNTER, 160, 1),
      hook(COUNTER, 168, 1),
    ),
  ),
);

const questions = [
  ask(at(15), midi("Eb5"), { vel: 0.75 }),
  ask(at(142), midi("E5"), { vel: 0.95 }),
  ask(at(190), midi("Eb5"), { vel: 0.7, hold: 12 }),
];

export const question: Note[] = questions.flatMap((one) => one.notes);

export const needle: Hit[] = byTime(
  HEADS.map((bar): Hit => ({ step: at(bar, 1.6), vel: bar < 64 ? 1 : 0.82, tag: "needle", free: true })),
  questions.map((one) => one.stroke),
);

export const knock: Hit[] = DROPS.map((bar) => knockAt(TRACK, bar));

export const steelVoices: Record<"steel1" | "steel2" | "steel3" | "steel4", Line[]> = (() => {
  const quiet = (lines: Line[]): Line[] => holed(lines.filter((line) => line.step !== at(30) && line.step !== at(110)));
  const [one] = voiceLines(0, CHORD_END);
  const [, two, three, four] = voiceLines(8, CHORD_END);
  return { steel1: quiet(one), steel2: quiet(two), steel3: quiet(three), steel4: quiet(four) };
})();

type Voice = 0 | 1 | 2 | 3;
const VOICES: readonly Voice[] = [0, 1, 2, 3];

const slipOf = (chord: Chord, voice: Voice | "bass"): (typeof slips)[number] | undefined =>
  slips.find((slip) => slip.voice === voice && slip.step >= at(chord.bar) && slip.step < at(chord.bar + chord.bars));

const pitchAt = (chord: Chord, voice: Voice, step: number): number => {
  const slip = slipOf(chord, voice);
  return slip !== undefined && step < slip.step ? slip.from : chord.voices[voice];
};

type Touch = { step: number; len: number; vel: number };

const DROP_TOUCH: readonly Touch[] = [
  { step: 0, len: 7, vel: 0.85 },
  { step: 10, len: 3, vel: 0.6 },
  { step: 19, len: 3, vel: 0.55 },
  { step: 24, len: 5.5, vel: 0.7 },
];
const PUSH_TOUCH: readonly Touch[] = [
  { step: 0, len: 5, vel: 0.85 },
  { step: 6, len: 3, vel: 0.55 },
  { step: 14, len: 1.6, vel: 0.5 },
  { step: 16, len: 5, vel: 0.75 },
  { step: 22, len: 7, vel: 0.65 },
];
const HALF_TOUCH: readonly Touch[] = [
  { step: 0, len: 14, vel: 0.75 },
  { step: 16, len: 13, vel: 0.65 },
];
const LONG_TOUCH: readonly Touch[] = [{ step: 0, len: 30, vel: 0.7 }];
const STAB: readonly Touch[] = [{ step: 0, len: 2, vel: 0.95 }];

const comp = (fromBar: number, toBar: number, touches: readonly Touch[]): Note[] =>
  chords
    .filter((chord) => chord.bar >= fromBar && chord.bar < toBar)
    .flatMap((chord) =>
      touches.flatMap((touch) => {
        const step = at(chord.bar) + touch.step;
        return VOICES.map((voice): Note => {
          const slip = slipOf(chord, voice);
          const len = slip !== undefined && slip.step > step ? Math.min(touch.len, slip.step - step) : touch.len;
          return { step, len, midi: pitchAt(chord, voice, step), vel: touch.vel };
        });
      }),
    );

export const rhodes: Note[] = holed(
  byTime(
    comp(8, 24, LONG_TOUCH),
    comp(24, 30, HALF_TOUCH),
    comp(30, 32, STAB),
    comp(32, 48, DROP_TOUCH),
    comp(48, 64, PUSH_TOUCH),
    comp(64, 72, LONG_TOUCH),
    comp(72, 80, HALF_TOUCH),
    comp(80, 96, LONG_TOUCH),
    comp(96, 110, HALF_TOUCH),
    comp(110, 112, STAB),
    comp(112, 128, DROP_TOUCH),
    comp(128, THIN, PUSH_TOUCH),
    comp(THIN, ASCENT, LONG_TOUCH),
    comp(144, 160, DROP_TOUCH),
    comp(160, 176, PUSH_TOUCH),
    comp(176, CHORD_END, LONG_TOUCH),
  ),
);

type Tone = "root" | "low" | "side" | "high" | "octave";

const BASS_TONES: Record<string, string> = {
  Db2: "Ab1 Bb1 Ab2 Db3",
  C2: "G1 Bb1 G2 C3",
  F1: "C2 Eb2 C2 F2",
  Eb2: "Bb1 C2 Bb2 Eb3",
  Bb1: "F1 G1 F2 Bb2",
  D2: "A1 B1 A2 D3",
  "C#2": "G#1 B1 G#2 C#3",
  "F#1": "C#2 E2 C#2 F#2",
  E2: "B1 C#2 B2 E3",
  B1: "F#1 A1 F#2 B2",
  G1: "D2 E2 D2 G2",
  A1: "E1 F#1 E2 A2",
};

const TONE_ORDER = ["root", "low", "side", "high", "octave"] as const;

const bassTone = (root: string, tone: Tone): number => {
  const name = [root, ...(BASS_TONES[root]?.split(" ") ?? [])][TONE_ORDER.indexOf(tone)];
  if (name === undefined) throw new Error("ベースの音の表にない根音です: " + root);
  return midi(name);
};

type Move = readonly [step: number, len: number, tone: Tone, vel: number, way?: "slide" | "settle"];

const RIFF: Record<string, readonly Move[]> = {
  hold: [[0, 14, "root", 0.9]],
  half: [[0, 7, "root", 1], [8, 6, "root", 0.8]],
  long: [[0, 9, "root", 1], [10, 4, "root", 0.85]],
  rest: [[0, 5.5, "root", 1], [7, 7.4, "root", 0.95, "settle"]],
  walk: [[0, 5.5, "root", 1], [10, 4, "root", 0.9]],
  lift: [[0, 3.4, "root", 1], [6, 1.6, "high", 0.72], [8, 1.7, "side", 0.75], [10, 1.8, "low", 0.8], [12, 2.6, "root", 0.92, "slide"]],
  talk: [[0, 2.6, "root", 1], [3, 1.5, "root", 0.68], [6, 1.7, "high", 0.75], [8, 1.7, "side", 0.78], [10, 4, "root", 0.92]],
  sway: [[0, 5.5, "root", 1], [7, 2.6, "low", 0.8], [10, 4.2, "root", 0.92, "slide"]],
  jump: [
    [0, 1.7, "root", 1],
    [2, 1, "octave", 0.55],
    [3, 2.6, "root", 0.8],
    [6, 1.7, "side", 0.75],
    [8, 1.7, "low", 0.8],
    [10, 1.6, "root", 0.9],
    [12, 2.4, "side", 0.8, "slide"],
  ],
  dive: [[0, 7.5, "root", 1], [8, 1.7, "high", 0.75], [10, 4.2, "low", 0.92, "slide"]],
  stab: [[0, 1.6, "root", 1]],
};

const bassLine = (fromBar: number, names: string, times = 1): Note[] =>
  Array.from({ length: times }, () => names.split(" "))
    .flat()
    .flatMap((name, index) => {
      const bar = fromBar + index;
      const chord = chordAt(bar);
      const slip = slipOf(chord, "bass");
      const root = slip !== undefined && at(bar) < slip.step ? slip.from : chord.bass;
      const moves = RIFF[name];
      if (moves === undefined) throw new Error("ベースの型がありません: " + name);
      return moves.map(([step, len, tone, vel, way]): Note => {
        const note: Note = { step: at(bar, step), len, midi: tone === "root" ? root : bassTone(chord.root, tone), vel };
        if (slip !== undefined && note.step === slip.step) return { ...note, glide: true, tag: "slip" };
        if (way === "slide") return { ...note, glide: true };
        return way === "settle" ? { ...note, tag: "settle" } : note;
      });
    });

const entering = (events: readonly Note[]): Note[] =>
  events.map((note, index) => {
    const before = events[index - 1];
    const near = before !== undefined && note.step % 32 === 0 && Math.abs(before.midi - note.midi) <= 3 && note.step - (before.step + before.len) <= 3;
    return near && !HEADS.some((bar) => at(bar) === note.step) ? { ...note, glide: true } : note;
  });

const softer = (events: readonly Note[], amount: number): Note[] => events.map((note) => ({ ...note, vel: note.vel * amount }));
const floorless = (events: readonly Note[]): Note[] => events.map((note) => ({ ...note, midi: note.midi + 12 }));

export const bass: Note[] = holed(
  entering(
    byTime(
      floorless(bassLine(16, "hold hold hold hold hold hold hold rest")),
      floorless(bassLine(24, "half half half half half rest stab")),
      bassLine(32, "walk lift walk lift walk lift walk rest", 2),
      bassLine(48, "talk sway jump lift talk sway jump rest"),
      bassLine(56, "talk dive talk lift talk dive talk rest"),
      bassLine(64, "hold hold hold hold hold hold hold rest"),
      bassLine(72, "half long half long half long half rest"),
      softer(bassLine(80, "hold hold hold hold hold hold hold rest", 2), 0.72),
      softer(bassLine(96, "hold hold hold hold hold hold hold rest"), 0.85),
      floorless(bassLine(104, "half half half half half rest stab")),
      bassLine(112, "talk lift jump sway talk lift jump rest", 2),
      bassLine(128, "dive talk dive lift dive talk dive rest"),
      softer(bassLine(THIN, "hold long hold rest hold long hold rest"), 0.88),
      bassLine(144, "walk talk sway lift walk talk sway rest", 2),
      bassLine(160, "talk dive jump lift talk dive jump rest", 2),
      bassLine(176, "half half half half half half half rest"),
      bassLine(184, "hold hold hold rest"),
    ),
  ),
);

const patterns = (fromBar: number, rows: readonly string[], times: number, vel = 1): Hit[] =>
  repeat(rows.flatMap((row, index) => hits(row, { bar: index, vel })), rows.length, times).map((hit) => ({ ...hit, step: hit.step + at(fromBar) }));

const KICK_A = ["X.........X.....", "X.........X.....", "X.........X.....", "X......x..X....."];
const KICK_B = ["X.........X.....", "X.....x...X.....", "X.........X.....", "X..x......X..x.."];
const KICK_C = ["X.x.......X.....", "X.........Xx....", "X.x.......X.....", "X......x..X..x.."];
const ONCE = "X...............";

const FLOORLESS = [[24, DROP1], [104, DROP2], [THIN, ASCENT]] as const;

export const kick: Hit[] = byTime(
  beaten(
    byTime(
      patterns(16, [ONCE, "X.........x....."], 4, 0.72),
      patterns(32, KICK_A, 4),
      patterns(48, KICK_B, 4),
      patterns(64, [ONCE, "X.............x."], 4),
      patterns(72, KICK_A, 2),
      patterns(96, [ONCE], 8, 0.75),
      patterns(112, KICK_C, 4),
      patterns(128, KICK_B, 4),
      patterns(144, KICK_C, 4),
      patterns(160, KICK_B, 4),
      patterns(176, KICK_A, 2),
    ),
  ),
  LOOSENINGS.filter(({ unit }) => unit >= 1).map(({ bar, unit }): Hit => ({ step: at(bar - unit), vel: 0.85 })),
).filter(({ step }) => !FLOORLESS.some(([from, to]) => step >= at(from) && step < at(to)));

const BACKBEAT = "....X.......X...";
const HALFTIME = "........X.......";

export const snare: Hit[] = thinned(beaten(
  byTime(
    patterns(24, [BACKBEAT], 6, 0.95),
    patterns(32, [BACKBEAT], 32),
    patterns(64, [HALFTIME], 8),
    patterns(72, [BACKBEAT], 8),
    patterns(104, [BACKBEAT], 6, 0.9),
    patterns(112, [BACKBEAT], 64),
    patterns(176, [BACKBEAT], 8, 0.92),
  ),
));

const GHOST_A = [".......4.3.....5", ".......4.3....34", "..3....4.3.....5", ".......4.5...3.4"];
const GHOST_B = [".2.....5.4.....5", "..3....5.4....45", ".2.....5.4..3..5", "..3..2.5.4...545"];

export const ghost: Hit[] = humanize(
  thinned(beaten(
    byTime(
      patterns(32, GHOST_A, 4),
      patterns(48, GHOST_B, 4),
      patterns(64, ["......3...4....5", "..3...3...4..3.4"], 4),
      patterns(72, GHOST_A, 2),
      patterns(112, GHOST_B, 16),
      patterns(176, GHOST_A, 2, 0.8),
    ),
  )),
  "ghost",
  0.12,
);

const HAT_A = ["x.4.x.6.x.4.x.7.", "x.4.x.6.x.4.x.75"];
const HAT_B = ["7353735373537353", "7353735373537356"];
const HAT_OFF = ["..x...x...x...x."];

export const hat: Hit[] = humanize(
  thinned(beaten(
    byTime(
      patterns(12, HAT_OFF, 4, 0.5),
      patterns(16, HAT_A, 4, 0.7),
      patterns(24, HAT_A, 3, 0.85),
      patterns(32, HAT_A, 8),
      patterns(48, HAT_B, 8),
      patterns(64, ["x...6...x...6..."], 8, 0.75),
      patterns(72, HAT_A, 4, 0.85),
      patterns(100, HAT_OFF, 4, 0.6),
      patterns(104, HAT_B, 3, 0.85),
      patterns(112, HAT_B, 32),
      patterns(176, HAT_A, 4, 0.8),
    ),
  )),
  "hat",
  0.1,
);

export const openHat: Hit[] = beaten(
  byTime(
    patterns(40, ["......x.......x."], 8, 0.75),
    patterns(56, ["......x.......x."], 8, 0.85),
    patterns(112, ["......x.......x."], 16, 0.85),
    patterns(144, ["......x.......x."], 32, 0.9),
  ),
);

const sixteenths = (fromBar: number, toBar: number, vel: number): Hit[] =>
  Array.from({ length: (toBar - fromBar) * 16 }, (_, index) => ({ step: at(fromBar) + index, vel }));

const loosened = (events: readonly Hit[]): Hit[] =>
  swing(events, 54).map((hit) => (Math.abs(hit.step - Math.round(hit.step)) > 0.001 ? { ...hit, free: true } : hit));

export const shaker: Hit[] = loosened(
  tidal(
    byTime(
      sixteenths(16, 30, 0.5),
      sixteenths(32, 64, 0.66),
      sixteenths(72, 78, 0.6),
      sixteenths(104, 108, 0.55),
      sixteenths(112, THIN, 0.66),
      sixteenths(ASCENT, 176, 0.66),
      sixteenths(176, 182, 0.5),
    ).filter(({ step }) => !inHole(step)),
    0.33,
  ).map((hit) => (loosening(hit.step) ? { ...hit, vel: hit.vel * 0.7 } : hit)),
);

export const ride: Hit[] = humanize(
  beaten(
    byTime(
      patterns(56, ["x...6...x...6..."], 8, 0.8),
      patterns(128, ["x.5.7.5.x.5.7.5."], 8, 0.85),
      patterns(160, ["x.5.7.5.x.5.7.5."], 16, 0.95),
    ),
  ),
  "ride",
  0.08,
);

export const crash: Hit[] = [DROP1, 48, STRAIN, DROP2, 128, ASCENT, 160, WAKING].map((bar) => ({
  step: at(bar),
  vel: bar === DROP1 || bar === DROP2 || bar === ASCENT ? 1 : 0.8,
}));

const BRUSH = ["7..3x.53.5.3x..4", "6..3x.5..53.x.34", "7..3x.53.5.3x..4", "6.3.x.53.53.x345"];

export const brush: Hit[] = humanize(
  beaten(
    byTime(
      patterns(16, BRUSH, 2, 0.7),
      patterns(24, BRUSH, 2, 0.85).filter(({ step }) => step < at(30)),
      patterns(32, BRUSH, 8),
      patterns(64, ["7..3..5.x..3..5.", "6..3..5.x..35.34"], 4, 0.8),
      patterns(72, BRUSH, 2, 0.9),
      patterns(96, ["....6.......6...", "....6..3....6.4."], 4, 0.6),
      patterns(104, BRUSH, 1, 0.8),
      patterns(THIN, BRUSH, 2, 0.95),
      patterns(176, BRUSH, 2, 0.8),
    ),
  ),
  "brush",
  0.12,
);

const breakNamed = (name: string): Break => {
  const row = findBreaks({ name })[0];
  if (row === undefined) throw new Error("ブレイクの一覧にありません: " + name);
  return row;
};

export const LOOP_A = breakNamed("Drum_Break37(");
export const LOOP_B = breakNamed("Drum_Break39(");
export const LOOP_SIDE = breakNamed("Drum_Break97(");

const looped = (row: Break, fromBar: number, toBar: number, vel: number): Array<Hit & { slice: number }> =>
  beaten(breakHits(row, { bar: fromBar, times: (toBar - fromBar) / row.bars, tightness: 0.85 })).map((hit) => ({ ...hit, vel: hit.vel * vel }));

export const loopA = byTime(looped(LOOP_A, 24, 30, 0.7), looped(LOOP_A, 32, 64, 1), looped(LOOP_A, 72, 78, 0.8), looped(LOOP_A, 176, 184, 0.75));
export const loopB = byTime(looped(LOOP_B, 104, 110, 0.75), looped(LOOP_B, 112, THIN, 1), looped(LOOP_B, ASCENT, 176, 1));
export const loopSide = looped(LOOP_SIDE, THIN, ASCENT, 1);

const STICKS = ["6...x.4..5..x..4", "6..4x.4..4.5x.4.", "6...x.4..5..x..5", "6.4.x.45.4.5x456"];

export const stick: Hit[] = humanize(thinned(beaten(patterns(112, STICKS, 16))), "stick", 0.12);

export const fill: Hit[] = LOOSENINGS.flatMap(({ bar, unit, vel }) => loosen(bar, { unit, vel, softer: 0.87 }));

export const snap: Hit[] = thinned(beaten(patterns(128, [BACKBEAT], 48, 0.85)));

export const stir: Hit[] = byTime(
  patterns(12, ["6.......8......."], 4, 0.8),
  patterns(16, ["7.......9......."], 14, 0.8),
  patterns(64, ["8.......x......."], 8, 0.9),
  patterns(96, ["6.......8......."], 8, 0.9),
  patterns(THIN, ["8.......x......."], 7, 0.9),
  patterns(184, ["8.......9......."], 4, 0.8),
);

const PICK: readonly Voice[] = [3, 1, 2, 3, 1, 2, 3, 2, 3, 1, 2, 3, 1, 2, 0, 2];

export const chatter: Note[] = tidal(
  chords
    .filter(({ bar }) => (bar >= 40 && bar < 64) || (bar >= 72 && bar < 78) || (bar >= 112 && bar < THIN) || (bar >= ASCENT && bar < 176))
    .flatMap((chord) =>
      Array.from({ length: 32 }, (_, index): Note => {
        const voice = PICK[index % 16] ?? 3;
        const step = at(chord.bar) + index;
        return { step, len: 0.8, midi: pitchAt(chord, voice, step) + (voice < 2 ? 12 : 0), vel: index % 16 === 0 ? 0.72 : 0.56 };
      }),
    )
    .filter(({ step }) => !inHole(step)),
  0.4,
);

const rocking = (fromBar: number, toBar: number): Note[] =>
  voiceLines(fromBar, toBar)[0].map(
    (line): Note => ({ step: line.step, len: line.len, midi: line.midi, vel: 0.75, ...(line.tag === undefined ? {} : { glide: true, tag: line.tag }) }),
  );

const lullaby = (bar: number, transpose = 0): Note[] => softer(settling(legato(hook(PHRASE, bar, transpose - 24))), 1.06);

export const hum: Note[] = holed(
  byTime(rocking(8, 30), lullaby(48), lullaby(52), rocking(56, 64), rocking(80, 110), rocking(128, 142), rocking(160, 184), upTo(lullaby(184, 1), 186)),
);

export const steelEntry: Note[] = holed(settling(legato(hook(HOOK_A, DROP2, 1))));

export const violins: Note[] = holed(
  byTime(
    notes("F#5 - G#5 - B5 - C#6 -", { bar: 152, res: 16, gate: 0.985, vel: 0.85 }),
    notes("F#5 - G#5 - B5 - C#6 - | E6 - C#6 - B5 - G#5 -", { bar: 160, res: 16, gate: 0.985 }),
  ),
);

export const cues = {
  firstQuestion: at(30, 7.5),
  secondQuestion: at(110, 7.5),
  answer: at(186, 6),
} as const;
