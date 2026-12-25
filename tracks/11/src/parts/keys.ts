import { existsSync } from "node:fs";
import {
  adsr,
  at,
  automate,
  byTime,
  chorus,
  curve,
  drive,
  echo,
  eq,
  fade,
  gained,
  highpass,
  humanize,
  ladder,
  lfo,
  lowpass,
  midi,
  mixInto,
  notes,
  pan,
  pitched,
  play,
  playAsk,
  playZones,
  random,
  readAudio,
  SAW,
  scale,
  sine,
  stereo,
  sum,
  svf,
  trimStart,
  unison,
  varispeed,
  type Grid,
  type Note,
  type Part,
  type Stereo,
  type Zone,
} from "../../../../common/src/index.ts";
import { chordAt } from "../harmony.ts";
import {
  between,
  BRIDGE,
  CHANT,
  DROP1,
  DROP2,
  DROP3,
  FILL_RESTS,
  HUSHED,
  isWeekend,
  LAST,
  PRE2,
  ROLL1,
  STEPS,
  STOP,
  VERSE2,
  WEEK1,
  WEEK2,
} from "../form.ts";
import { sungNotes } from "../melody.ts";
import { asset, ASSETS, clearOf, everyBar, holed, lifted, rested, tight } from "../tools.ts";
import { askNotes } from "./hand.ts";

const FLAT: Record<string, number> = { C1: 0.2, "F#1": 0.23, A1: 0.12, C2: 0.14, "F#2": 0.11, A2: 0.09 };

const zonesOf = (level: "H" | "L"): Zone[] =>
  [1, 2, 3, 4, 5, 6].flatMap((octave) =>
    ["C", "Ds", "Fs", "A"].flatMap((letter) => {
      const path = ASSETS + "piano/" + letter + String(octave) + "v" + level + ".flac";
      if (!existsSync(path)) return [];
      const name = letter.replace("s", "#") + String(octave);
      return [{ midi: midi(name), audio: pitched(trimStart(readAudio(path), -38, 0.6), FLAT[name] ?? 0) }];
    }),
  );

const seat = (note: Note): number => Math.max(-0.55, Math.min(0.55, (note.midi - 62) / 48));

const upright = (grid: Grid, events: readonly Note[], releaseSec: number): Stereo => {
  const soft = events.filter((note) => note.vel <= 0.62);
  const hard = events.filter((note) => note.vel > 0.62);
  return sum(
    playZones(grid, soft, zonesOf("L"), { releaseSec, pan: seat, velocityDb: 26 }),
    gained(playZones(grid, hard, zonesOf("H"), { releaseSec, pan: seat, velocityDb: 26 }), -4),
  );
};

const tone = (step: number, len: number, pitch: number, vel: number): Note => ({ step, len, midi: pitch, vel });
const Bb4 = midi("Bb4");
const Eb5 = midi("Eb5");
const C5 = midi("C5");
const D5 = midi("D5");

export const riffTop = (bar: number, vel: number, lift = 0): Note[] => {
  const friday = bar % 7 === 4;
  return [
    ...[0, 2, 4, 6, 8].map((step) => tone(at(bar, step), 2, Bb4 + lift, step === 0 ? vel : vel * 0.86)),
    tone(at(bar, 10), friday ? 2 : 3, Eb5 + lift, vel * 1.05),
    friday ? tone(at(bar, 12), 3, D5 + lift, vel * 0.9) : tone(at(bar, 13), 3, C5 + lift, vel * 0.9),
  ];
};

const hookTop = (bar: number, vel: number): Note[] => [
  ...[0, 4, 8, 12, 16].map((step) => tone(at(bar, step), 4, Bb4, vel)),
  tone(at(bar, 20), 6, Eb5, vel * 1.08),
  tone(at(bar, 26), 5, C5, vel * 0.92),
];

const held = (bar: number, len: number, vel: number, which: "low" | "mid" | "both" = "both"): Note[] => {
  const { low, mid, third } = chordAt(bar);
  const voices = [
    ...(which === "mid" ? [] : low.map((pitch) => [pitch, vel] as const)),
    ...(which === "low" ? [] : mid.map((pitch) => [pitch, vel * 0.92] as const)),
  ];
  return voices.flatMap(([pitch, level]) =>
    third !== undefined && third.from === pitch && len > third.step
      ? [tone(at(bar), third.step, pitch, level), { ...tone(at(bar, third.step), len - third.step, third.to, level), tag: "third" }]
      : [tone(at(bar), len, pitch, level)],
  );
};

const stabs = (bar: number, steps: ReadonlyArray<readonly [step: number, len: number]>, vel: number, lift = 0): Note[] => {
  const { mid, third } = chordAt(bar);
  return steps.flatMap(([step, len], index) =>
    mid.map((pitch) => {
      const moved = third !== undefined && third.from === pitch && step >= third.step - 0.5;
      const len2 = third !== undefined && third.from === pitch && !moved ? Math.min(len, third.step - step) : len;
      return tone(at(bar, step), len2, (moved ? third.to : pitch) + lift, vel * (index === 0 ? 1 : index % 2 === 0 ? 0.92 : 0.8));
    }),
  );
};

const intro = byTime(
  everyBar(0, 14, (bar) => !isWeekend(bar)).flatMap((bar) => [...held(bar, 15, bar < 7 ? 0.42 : 0.5), ...riffTop(bar, bar < 7 ? 0.52 : 0.6)]),
  [5, 12].flatMap((bar) => [...held(bar, 16, 0.36), ...held(bar + 1, 15, 0.34), ...hookTop(bar, 0.42)]),
);

const high = (bar: number, vel: number): Note[] => {
  const friday = bar % 7 === 4;
  return [
    tone(at(bar, 10), friday ? 2 : 3, Eb5 + 12, vel),
    friday ? tone(at(bar, 12), 3, D5 + 12, vel * 0.94) : tone(at(bar, 13), 3, C5 + 12, vel * 0.88),
  ];
};

const sung = sungNotes(["lead", "low", "high"]);
const verse = byTime(
  everyBar(14, STOP, (bar) => !isWeekend(bar)).flatMap((bar) => {
    const week = Math.floor(bar / 7);
    return [...held(bar, week === 2 ? 5 : 15, 0.5), ...(week === 2 ? stabs(bar, [[6, 3]], 0.42) : []), ...(week >= 3 ? clearOf(high(bar, 0.34), sung) : [])];
  }),
  [19, 26, 33].flatMap((bar) => [...held(bar, 16, 0.38), ...held(bar + 1, 15, 0.36), ...hookTop(bar, 0.34)]),
);

const before = (from: number): Note[] => everyBar(from + 1, from + 7).flatMap((bar) => held(bar, 15.5, bar === from + 1 ? 0.5 : 0.44));

const COMP_A = [[0, 3], [3, 3], [6, 4], [10, 5]] as const;
const COMP_B = [[0, 6], [6, 4], [10, 5]] as const;
const COMP_C = [[0, 3], [3, 3], [6, 2], [8, 3], [11, 4]] as const;
const COMP_D = [[0, 4], [6, 2], [8, 3], [11, 2], [13, 3]] as const;

const comping = (from: number, shapes: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, vel: number): Note[] =>
  everyBar(from, from + 16).flatMap((bar): Note[] => {
    if (bar === from + 13) return held(bar, 12, vel * 0.86);
    if (bar === from + 14) return held(bar, 15, 0.5);
    if (bar === from + 15) return held(bar, 15, vel * 0.84);
    return [
      ...chordAt(bar).low.map((pitch) => tone(at(bar), 6, pitch, vel * 0.93)),
      ...stabs(bar, shapes[(bar - from) % shapes.length]!, vel),
    ];
  });

const rolling = everyBar(ROLL1, ROLL1 + 14).flatMap((bar) => {
  const lift = bar >= ROLL1 + 8 ? 12 : 0;
  return [...chordAt(bar).low.map((pitch) => tone(at(bar), 3, pitch, 0.66)), ...stabs(bar, [[3, 2], [11, 2], [14, 1.5]], 0.74, lift)];
});

const far = everyBar(BRIDGE, BRIDGE + 15).flatMap((bar) => {
  const { low, mid } = chordAt(bar);
  const even = (bar - BRIDGE) % 2 === 0;
  if (bar >= BRIDGE + 12) return bar === BRIDGE + 14 ? held(bar, 15, 0.42) : held(bar, 15, 0.46);
  if (even) return [...low.map((pitch) => tone(at(bar), 30, pitch, 0.48)), ...mid.map((pitch, index) => tone(at(bar, 4 + index * 2), 26 - index * 2, pitch, 0.42 - index * 0.02))];
  return [tone(at(bar, 4), 10, mid.at(-1)! + 12, 0.3), tone(at(bar, 10), 6, mid.at(-2)! + 12, 0.26)];
});

const PULSES = [[0], [0], [0, 8], [0, 8], [0, 4, 8, 12], [0, 4, 8, 12], [0, 2, 4, 6, 8, 10, 12], [0, 2, 4, 6, 8, 10, 12, 14]] as const;
const climbing = PULSES.flatMap((places, index) => {
  const bar = STEPS + index;
  const vel = 0.42 + index * 0.055;
  const len = Math.min(15, 16 / places.length) - 0.25;
  return [
    ...chordAt(bar).low.map((pitch) => tone(at(bar), 15, pitch, vel)),
    ...places.flatMap((step) => chordAt(bar).mid.map((pitch) => tone(at(bar, step), len, pitch, vel * (step === 0 ? 1 : 0.88)))),
  ];
});

const calendar = everyBar(DROP3, DROP3 + 13).flatMap((bar) => [
  ...chordAt(bar).low.map((pitch) => tone(at(bar), 3, pitch, 0.8)),
  ...stabs(bar, [[0, 3], [6, 3], [10, 3]], 0.8),
  ...clearOf(riffTop(bar, 0.6, 12), sung),
]);
const ending = [DROP3 + 13, DROP3 + 14, DROP3 + 15].flatMap((bar) => held(bar, bar === DROP3 + 13 ? 12 : 15, bar === DROP3 + 13 ? 0.78 : 0.5));
const chanting = everyBar(CHANT, CHANT + 3).flatMap((bar) => clearOf([...riffTop(bar, 0.5 + (bar - CHANT) * 0.06), ...riffTop(bar, 0.46, -12)], sung));
const solo = [CHANT + 3, WEEK1 + 5, WEEK2 + 5].flatMap((bar) => [...held(bar, 16, 0.4), ...held(bar + 1, bar === CHANT + 3 ? 12 : 15, 0.38)]);
const weekdays = [...everyBar(WEEK1, WEEK1 + 5), ...everyBar(WEEK2, WEEK2 + 5)];
const grand = weekdays.flatMap((bar) => [
  ...chordAt(bar).low.map((pitch) => tone(at(bar), 6, pitch, 0.8)),
  ...stabs(bar, [[0, 5]], 0.7),
  ...clearOf([...riffTop(bar, 0.86), ...riffTop(bar, 0.74, 12)], sung),
]);
const last = [LAST, LAST + 1, LAST + 2, LAST + 3].flatMap((bar) => held(bar, 15, [0.48, 0.46, 0.42, 0.36][bar - LAST]!));

const pianoNotes = humanize(
  rested(holed(
    byTime(
      intro,
      verse,
      before(STOP),
      comping(DROP1, [COMP_A, COMP_B], 0.84),
      rolling,
      held(PRE2, 15.5, 0.46),
      before(PRE2),
      comping(DROP2, [COMP_C, COMP_D], 0.86),
      far,
      climbing,
      calendar,
      ending,
      chanting,
      solo,
      grand,
      last,
    ),
    HUSHED,
  ), FILL_RESTS),
  "piano",
  0.05,
);

const BPM_SWAY = 170 / 60 / 2;

const HOMELY = [[0, 5], [6, 3], [11, 4]] as const;
const electricNotes = humanize(
  rested(byTime(
    everyBar(VERSE2, VERSE2 + 16).flatMap((bar) => ((bar - VERSE2) % 2 === 0 ? stabs(bar, HOMELY, 0.62) : stabs(bar, [[0, 7], [8, 6]], 0.56))),
    [ROLL1 + 14, ROLL1 + 15].flatMap((bar) => held(bar, 15, 0.4, "mid")),
  ), FILL_RESTS),
  "electric",
  0.06,
);

type Stumble = readonly [bar: number, stop: number, late: number];
const STUMBLES: readonly Stumble[] = [
  [VERSE2 + 4, 5, 0],
  [VERSE2 + 6, 6, 0],
  [VERSE2 + 8, 5, 0],
  [VERSE2 + 10, 6, 0.6],
  [VERSE2 + 12, 6, 0.9],
  [VERSE2 + 14, 6, 1.4],
];
const wrongSteps = STUMBLES.flatMap(([bar, stop, late]) =>
  riffTop(bar, 0.7)
    .slice(0, stop)
    .map((note, index): Note => ({ ...note, step: note.step + (index === stop - 1 ? late : 0), tag: "stumble", free: true })),
);
const neighbourNotes = rested(byTime(
  clearOf(
    wrongSteps,
    byTime(
      sungNotes(["lead"]),
      everyBar(VERSE2, VERSE2 + 16).flatMap((bar) => held(bar, 15.5, 0.5)),
    ),
  ),
  holed(
    clearOf(
      everyBar(DROP2, DROP2 + 13).flatMap((bar) => riffTop(bar, 0.8)),
      byTime(sungNotes(["lead", "low", "high", "choir"]), everyBar(DROP2, DROP2 + 16).flatMap((bar) => held(bar, 15.5, 0.5))),
    ),
    HUSHED,
  ),
), FILL_RESTS);

const bottleOf = (bar: number): Note[] => {
  const { name } = chordAt(bar);
  const third = name === "Gm7" ? "D4" : "Eb4";
  const fall = name === "Abm6" ? "Cb4" : "C4";
  return notes("Bb3 . Bb3? . Bb3 . Bb3? . Bb3 . " + third + "! - . " + fall + " - .", { bar });
};
const bottleNotes = humanize(
  rested(holed(
    byTime(
      everyBar(DROP1, DROP1 + 13).flatMap(bottleOf),
      everyBar(ROLL1 + 8, ROLL1 + 14).flatMap((bar) => notes("Eb5 . C5? Bb4 . Eb5? . C5 . Bb4? Eb5 . C5? . Bb4 .", { bar })),
    ),
    HUSHED,
  ), FILL_RESTS),
  "bottle",
  0.08,
);

const PAD_RESTS = FILL_RESTS.map(([from, to]) => [from - 1, to] as const);
const padBars = [...everyBar(DROP1, ROLL1 + 14), ...everyBar(DROP2, DROP2 + 16), ...everyBar(BRIDGE, BRIDGE + 12), ...everyBar(DROP3, DROP3 + 16), ...weekdays];
const padNotes = lifted(
  rested(padBars.flatMap((bar) => held(bar, 15.6, bar >= ROLL1 && bar < DROP2 ? 0.6 : between(bar, BRIDGE, STEPS) ? 0.55 : 0.86, "mid")), PAD_RESTS),
  sung,
  (note) => (note.midi < 60 ? [12, 0] : [0]),
);

const sawBars = [...everyBar(DROP3, DROP3 + 13), ...weekdays];
const sawNotes = rested(holed(
  lifted(
    sawBars.flatMap((bar) => stabs(bar, bar < CHANT ? [[0, 2], [3, 2], [6, 3], [11, 1.5], [14, 1.5]] : [[0, 1.5], [6, 2], [10, 2.5]], 0.8)),
    sung,
    () => [12, 0],
  ),
  HUSHED,
), FILL_RESTS);

const electric = (grid: Grid, events: readonly Note[]): Stereo => {
  const raw = play(
    grid,
    events,
    0.5,
    ({ note, frequency, heldSec, length }) => {
      const bark = curve([[0, 0.3 * note.vel], [0.25, 0.1, -2], [1.6, 0.035]], length);
      const tine = curve([[0, 0.05 * note.vel], [0.09, 0, -2], [2, 0]], length);
      const move = sine(frequency, length, { phaseMod: scale(sine(frequency * 14, length), tine) });
      const body = sine(frequency, length, { phaseMod: scale(move, bark) });
      return scale(body, adsr({ attack: 0.003, decay: 1.5, sustain: 0.32, release: 0.35 }, heldSec, length));
    },
    { pan: (note) => seat(note) * 0.6 },
  );
  const sway = lfo(BPM_SWAY, grid.length, { shape: "sine", low: -0.5, high: 0.5 });
  return chorus(pan(drive(highpass(raw, 140, 12), { shape: "tube", gainDb: 5, bias: 0.1, trimDb: -4 }), sway), { mix: 0.3, depthMs: 3, rateHz: 0.4 });
};
export const keys: Record<string, Part> = {
  piano: {
    stem: "piano",
    kind: "note",
    events: pianoNotes,
    render: ({ grid }) => upright(grid, pianoNotes, 0.22),
  },
  question: {
    stem: "piano",
    kind: "note",
    events: askNotes,
    render: ({ grid }) => {
      const zone = zonesOf("H").reduce((best, item) => (Math.abs(item.midi - Bb4) < Math.abs(best.midi - Bb4) ? item : best));
      return gained(
        playAsk(
          grid,
          askNotes,
          0.5,
          ({ note, semitones, heldSec, length }) => {
            const rate = semitones.map((move) => 2 ** ((note.midi - zone.midi + move) / 12));
            return fade(varispeed(zone.audio, rate), 0.0008, Math.min(0.45, length / 48000 - heldSec + 0.1));
          },
          { depth: 0.5 },
        ),
        2,
      );
    },
  },
  electric: {
    stem: "home",
    kind: "note",
    events: electricNotes,
    render: ({ grid }) => gained(electric(grid, electricNotes), -7),
  },
  neighbour: {
    stem: "wall",
    kind: "note",
    events: neighbourNotes,
    render: ({ grid }) => {
      const shut = neighbourNotes.filter((note) => note.step < at(DROP2));
      const wide = neighbourNotes.filter((note) => note.step >= at(DROP2));
      const behind = eq(lowpass(upright(grid, shut, 0.35), 900, 24), [
        { kind: "bell", hz: 180, db: 4, q: 1.2 },
        { kind: "bell", hz: 520, db: 3, q: 1.4 },
      ]);
      const window = eq(highpass(upright(grid, wide, 0.25), 300, 12), [{ kind: "bell", hz: 1900, db: 3, q: 0.8 }]);
      return sum(pan({ left: behind.left, right: behind.right }, 0.6), gained(pan(window, 0.62), 1));
    },
  },
  bottle: {
    stem: "kitchen",
    kind: "note",
    events: bottleNotes,
    render: ({ grid }) => {
      const source = asset("home/bottle");
      const glass = highpass(asset("home/glass-vase"), 1500, 24);
      const root = 46.76;
      const zones = [46, 58, 63, 70, 75].map((pitch) => ({ midi: pitch, audio: pitched(source, pitch - root) }));
      const body = playZones(grid, bottleNotes, zones, { releaseSec: 0.12, velocityDb: 18, pan: (_, index) => (index % 2 === 0 ? -0.5 : 0.5) });
      const spark = playZones(grid, bottleNotes, [{ midi: 63, audio: glass }], { releaseSec: 0.05, velocityDb: 24, pan: (_, index) => (index % 2 === 0 ? -0.5 : 0.5) });
      return sum(drive(body, { shape: "tube", gainDb: 7, bias: 0.12, trimDb: -5 }), gained(spark, -20));
    },
  },
  pad: {
    stem: "pad",
    kind: "note",
    events: padNotes,
    render: ({ grid }) => {
      const raw = play(grid, padNotes, 0.35, ({ frequency, heldSec, length, index }) =>
        scale(
          sum(
            unison(SAW, frequency, length, { voices: 5, cents: 14, spread: 1, seed: "pad" + String(index) }),
            scale(unison(SAW, frequency / 2, length, { voices: 2, cents: 6, spread: 0.6, seed: "low" + String(index) }), 0.35),
          ),
          adsr({ attack: 0.05, decay: 0.6, sustain: 0.85, release: 0.3 }, heldSec, length),
        ),
      );
      const open = automate(grid, [
        [0, 1900],
        [at(BRIDGE), 1900],
        [at(BRIDGE, 1), 700],
        [at(DROP3) - 1, 900],
        [at(DROP3), 2900],
        [at(LAST), 2900],
      ]);
      return chorus(highpass(lowpass(raw, open, 24), 230, 12), { mix: 0.45, depthMs: 5, rateHz: 0.3 });
    },
  },
  saws: {
    stem: "stabs",
    kind: "note",
    events: sawNotes,
    render: ({ grid }) => {
      const raw = play(grid, sawNotes, 0.12, ({ note, frequency, heldSec, length, index }) => {
        const saw = unison(SAW, frequency, length, { voices: 7, cents: 19, spread: 1, seed: "stab" + String(index) });
        const cut = curve([[0, 5200 * note.vel], [0.09, 2100, -2], [heldSec + 0.12, 1100]], length);
        return scale(ladder(saw, cut, { resonance: 0.18, drive: 1.2 }), adsr({ attack: 0.002, decay: 0.18, sustain: 0.55, release: 0.09 }, heldSec, length));
      });
      return highpass(drive(raw, { shape: "soft", gainDb: 4, trimDb: -3 }), 260, 24);
    },
  },
  glasses: {
    stem: "kitchen",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      const rim = tight(asset("home/steel-bowl"));
      const source = random("glasses");
      for (const bar of [ROLL1 + 8, DROP2 + 8, DROP3, DROP3 + 8, WEEK1, WEEK2]) {
        mixInto(out, gained(rim, -9), grid.sample(at(bar)), { pan: source.range(-0.7, 0.7) });
      }
      return svf(echo(out, { sec: 3 * grid.stepSec, feedback: 0.4, pingPong: true, lowHz: 800, highHz: 9000 }), "high", 900);
    },
  },
};
