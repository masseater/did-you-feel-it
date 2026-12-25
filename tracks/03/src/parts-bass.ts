import {
  adsr,
  comb,
  curve,
  db,
  drive,
  eq,
  highpass,
  hz,
  mixInto,
  normalize,
  scale,
  seconds,
  settle,
  SETTLE_HZ,
  settled,
  sine,
  stereo,
  sum,
  type AskVoice,
  type Grid,
  type Note,
  type Point,
  type Stereo,
} from "../../../common/src/index.ts";
import { sec } from "./plan.ts";
import type { Said } from "./score-bass.ts";
import { narrowLow, ROUND, SHUT, STAR, talk, TEETH, type Mouth, type Path } from "./voice.ts";

const LEVEL = db(-6);

export const lay = <T extends Note>(grid: Grid, events: readonly T[], make: (note: T, index: number) => Stereo, keyOf?: (note: T, index: number) => string): Stereo => {
  const out = stereo(grid.length);
  const kept = new Map<string, Stereo>();
  events.forEach((note, index) => {
    const key = keyOf?.(note, index) ?? [note.midi, note.len.toFixed(3), note.tag ?? ""].join("/");
    let audio = kept.get(key);
    if (audio === undefined) {
      audio = make(note, index);
      kept.set(key, audio);
    }
    mixInto(out, audio, grid.sample(note.step), { gain: LEVEL * db((Math.min(1, note.vel) - 1) * 14) });
  });
  return out;
};

const between = (from: Mouth, to: Mouth, amount: number): Mouth =>
  from.map((value, index) => value * (to[index]! / value) ** amount) as unknown as Mouth;

const snapped = (frequency: number, length: number, semitones: number, ms: number): Float32Array => {
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    out[index] = frequency * 2 ** ((semitones * Math.exp(-index / 48 / ms)) / 12);
  }
  return out;
};

const finish = (audio: Stereo, lowHz: number): Stereo => normalize(narrowLow(highpass(audio, lowHz, 24), 260), 0);

const held = (note: Note, gate = 1): number => sec(note.len) * gate;

const gateLevel = (on: number, off: number, attack = 0.0015): Point[] => [
  [0, 0],
  [attack, 1],
  [on, 1],
  [on + off, 0],
];

export const anchorVoice = (note: Note): Stereo => {
  const on = held(note, 0.96);
  const length = seconds(on + 0.05);
  const frequency = hz(note.midi);
  return finish(
    talk({
      frequency: snapped(frequency, length, 14, 11),
      length,
      seed: "anchor",
      path: [
        [0, STAR.a],
        [0.05, ROUND],
        [on, SHUT],
      ],
      level: gateLevel(on, 0.03),
      metal: { ratio: 2, index: [[0, 0.25], [0.05, 0.04], [on, 0]] },
      bodyDb: 5,
      gritDb: 16,
      boost: 0.6,
      topHz: 6000,
    }),
    85,
  );
};

export const growlVoice = (note: Note): Stereo => {
  const on = held(note, 0.97);
  const length = seconds(on + 0.05);
  const path: Path = [
    [0, SHUT],
    [on * 0.35, between(SHUT, STAR.a, 0.8)],
    [on * 0.62, STAR.a],
    [on, between(ROUND, SHUT, 0.6)],
  ];
  return finish(
    talk({
      frequency: snapped(hz(note.midi), length, 7, 14),
      length,
      seed: "growl",
      path,
      level: gateLevel(on, 0.03),
      flutter: { rateHz: 30, depth: 0.8, tilt: 0.3 },
      metal: { ratio: 1, index: [[0, 0.3], [on, 0.08]] },
      bodyDb: 4,
      gritDb: 18,
      crushDb: 6,
      boost: 0.9,
    }),
    85,
  );
};

const unsteady = (frequency: Float32Array, note: Said, on: number): Float32Array => {
  if (note.sway === undefined && note.drop === undefined) return frequency;
  const sway = settle(frequency.length, { depth: note.sway ?? 0, delaySec: note.len > 3 ? 0.12 : 0.045 });
  const from = on * 0.45;
  return frequency.map((value, index) => {
    const fallen = Math.max(0, Math.min(1, (index / 48000 - from) / (on - from))) ** 2;
    return value * 2 ** ((sway[index]! - (note.drop ?? 0) * fallen) / 12);
  });
};

export const saidKey = (note: Said): string => [note.midi, note.len.toFixed(3), note.tag, note.from, note.sway, note.shake, note.drop].join("/");

export const mouthVoice = (note: Said): Stereo => {
  const on = held(note, 0.94);
  const length = seconds(on + 0.06);
  const vowel: Mouth = note.tag === "a" ? STAR.a : STAR.e;
  const lips: Mouth = note.from === "teeth" ? TEETH : note.from === "e" ? STAR.e : SHUT;
  const [parted, opened] = note.from === "e" ? [0.09, 0.17] : [0.012, 0.058];
  return finish(
    talk({
      frequency: unsteady(snapped(hz(note.midi), length, 5, 16), note, on),
      length,
      seed: "mouth",
      cents: 2.5,
      ...(note.shake === undefined ? {} : { flutter: { rateHz: 30, depth: note.shake } }),
      path: [
        [0, lips],
        [parted, lips],
        [opened, vowel],
        [on * 0.86, vowel],
        [on + 0.04, between(vowel, ROUND, 0.6)],
      ],
      level: gateLevel(on, 0.035),
      metal: { ratio: 1, index: [[0, 0.12], [0.06, 0.03], [on, 0.05]] },
      breath: 0.05,
      gritDb: 15,
      crushDb: 5,
      bodyDb: -3,
      boost: 1.15,
      topHz: 9000,
    }),
    85,
  );
};

export const fallVoice = (note: Note): Stereo => {
  const on = held(note, 0.97);
  const length = seconds(on + 0.06);
  const frequency = snapped(hz(note.midi), length, 5, 16);
  const start = on * 0.52;
  for (let index = 0; index < length; index += 1) {
    const amount = Math.max(0, Math.min(1, (index / 48000 - start) / (on - start)));
    frequency[index]! *= 2 ** -(amount * amount * (3 - 2 * amount));
  }
  return finish(
    talk({
      frequency,
      length,
      seed: "fall",
      cents: 2.5,
      path: [
        [0, TEETH],
        [0.06, STAR.e],
        [on * 0.34, STAR.e],
        [on * 0.62, STAR.a],
        [on, SHUT],
      ],
      level: gateLevel(on, 0.04),
      flutter: { rateHz: 18, depth: 0.32, tilt: 0.4 },
      metal: { ratio: 1, index: [[0, 0.1], [on * 0.6, 0.04], [on, 0.2]] },
      breath: 0.05,
      gritDb: 17,
      crushDb: 6,
      bodyDb: 0,
      boost: 1.15,
      topHz: 9000,
    }),
    85,
  );
};

export const gunVoice = (note: Note, order: number): Stereo => {
  const on = held(note, 0.78);
  const length = seconds(on + 0.03);
  const open = between(SHUT, STAR.e, 0.25 + 0.15 * order);
  return finish(
    talk({
      frequency: snapped(hz(note.midi), length, 12, 9),
      length,
      seed: "gun",
      path: [
        [0, between(SHUT, open, 0.4)],
        [0.02, open],
        [on, between(open, ROUND, 0.4)],
      ],
      level: gateLevel(on, 0.014, 0.001),
      metal: { ratio: 1, index: [[0, 0.2], [on, 0.04]] },
      gritDb: 17,
      crushDb: 6,
      bodyDb: 0,
      topHz: 9500,
    }),
    85,
  );
};

export const stabVoice = (note: Note): Stereo => {
  const on = held(note, 0.9);
  const length = seconds(on + 0.07);
  const one = (semitones: number, seed: string): Stereo =>
    talk({
      frequency: snapped(hz(note.midi + semitones), length, 7, 10),
      length,
      seed,
      cents: 4,
      path: [
        [0, STAR.a],
        [0.03, STAR.e],
        [on, STAR.a],
      ],
      level: [
        [0, 0],
        [0.001, 1],
        [on * 0.5, 0.8],
        [on, 0.55],
        [on + 0.05, 0],
      ],
      metal: { ratio: 1.62, index: [[0, 0.2], [on * 0.6, 0.05], [on, 0.02]] },
      gritDb: 10,
      crushDb: 3,
      bodyDb: 1,
      boost: 0.6,
      topHz: 10000,
    });
  const chord = sum(one(0, "stab-root"), one(7, "stab-fifth"));
  return finish(drive(scale(chord, 0.6), { shape: "tanh", gainDb: 9, bias: 0.1 }), 110);
};

const RELEASE_STEPS = 9;

const settling = (from: Mouth, to: Mouth, start: number): Path => {
  const middle = between(from, to, 0.5);
  return Array.from({ length: RELEASE_STEPS }, (_, half) => {
    const reach = 2 ** (-half / 2);
    return [start + (half + 0.5) / (2 * SETTLE_HZ), between(middle, half % 2 === 0 ? to : from, reach)] as const;
  });
};

export const restVoice = (note: Note): Stereo => {
  const on = held(note, 0.98);
  const length = seconds(on + 0.08);
  return finish(
    talk({
      frequency: settled(hz(note.midi), length, { depth: 2.6 }),
      length,
      seed: "rest",
      cents: 3,
      path: [[0, SHUT], [0.012, SHUT], ...settling(STAR.a, STAR.e, 0.02)],
      level: gateLevel(on, 0.05),
      metal: { ratio: 1, index: [[0, 0.15], [on * 0.6, 0.02], [on, 0]] },
      breath: 0.05,
      gritDb: 16,
      crushDb: 5,
      bodyDb: 1,
      boost: 1.1,
      topHz: 8500,
    }),
    85,
  );
};

export const questionVoice = ({ frequency, heldSec, length }: AskVoice): Stereo => {
  const falls = frequency[Math.min(length - 1, seconds(0.2))]! < frequency[0]! * 0.9;
  return scale(
    finish(
      talk({
        frequency,
        length,
        seed: "question",
        cents: 2.5,
        path: falls
          ? [
              [0, STAR.e],
              [0.07, STAR.e],
              [0.24, STAR.a],
              [heldSec, STAR.a],
              [heldSec + 0.05, ROUND],
            ]
          : [
              [0, SHUT],
              [0.012, SHUT],
              [0.05, STAR.e],
              [heldSec, STAR.e],
            ],
        level: gateLevel(heldSec, 0.05),
        metal: { ratio: 1, index: [[0, 0.1], [heldSec, 0.03]] },
        breath: 0.05,
        gritDb: 15,
        crushDb: 5,
        bodyDb: -1,
        boost: 1.15,
        topHz: 9000,
      }),
      85,
    ),
    LEVEL,
  );
};

export const roarVoice = (note: Note): Stereo => {
  const on = held(note, 0.98);
  const length = seconds(on + 0.08);
  const long = note.len > 3;
  const rests = note.tag === "settle";
  const flutterHz = curve(
    [
      [0, 18],
      [on * 0.5, 30],
      [on, 60, -1.5],
    ],
    length,
  );
  const body = talk({
    frequency: rests ? settled(hz(note.midi), length, { depth: 3 }) : snapped(hz(note.midi), length, 9, 20),
    length,
    seed: "roar",
    cents: 3,
    path: rests
      ? [[0, SHUT], ...settling(STAR.a, STAR.e, 0.02)]
      : long
      ? [
          [0, SHUT],
          [on * 0.16, STAR.a],
          [on * 0.42, STAR.e],
          [on * 0.7, STAR.a],
          [on, SHUT],
        ]
      : [
          [0, STAR.e],
          [on * 0.4, STAR.a],
          [on, SHUT],
        ],
    level: gateLevel(on, 0.05),
    flutter: { rateHz: flutterHz, depth: 0.75, tilt: 0.25 },
    metal: { ratio: 0.5, index: [[0, 0.16], [on * 0.5, 0.08], [on, 0.2]] },
    breath: 0.06,
    bodyDb: 7,
    gritDb: 21,
    crushDb: 9,
    boost: 1,
    topHz: 8500,
  });
  const torn = drive(body, { shape: "fold", gainDb: 5, mix: 0.35 });
  return finish(sum(torn, scale(comb(highpass(body, 500, 12), hz(note.midi + 24), { feedback: 0.72, dampingHz: 5000, mix: 1 }), 0.22)), 85);
};

export const fiveVoice = (note: Note): Stereo => {
  const on = held(note, 0.92);
  const length = seconds(on + 0.05);
  const tag = note.tag ?? "low";
  const path: Path =
    tag === "low"
      ? [
          [0, STAR.a],
          [0.06, ROUND],
          [on, SHUT],
        ]
      : tag === "mid"
        ? [
            [0, SHUT],
            [0.035, STAR.a],
            [on, STAR.a],
          ]
        : [
            [0, TEETH],
            [0.03, STAR.e],
            [on, STAR.e],
          ];
  return finish(
    talk({
      frequency: snapped(hz(note.midi), length, tag === "low" ? 12 : 6, 10),
      length,
      seed: "five" + tag,
      cents: 2.5,
      path,
      level: [
        [0, 0],
        [0.001, 1],
        [on * 0.55, 0.85],
        [on, 0.5],
        [on + 0.03, 0],
      ],
      metal: { ratio: tag === "high" ? 1.62 : 1, index: [[0, 0.2], [on, 0.03]] },
      bodyDb: tag === "low" ? 5 : 0,
      gritDb: tag === "high" ? 11 : 17,
      crushDb: 5,
      boost: 1,
      topHz: 8800,
    }),
    tag === "low" ? 85 : 110,
  );
};

export const leadVoice = (note: Note): Stereo => {
  const on = held(note, 1);
  const length = seconds(on + 0.25);
  const frequency = settled(hz(note.midi), length, { depth: 0.9 });
  const one = (ratio: number, seed: string): Stereo =>
    talk({
      frequency: frequency.map((value) => value * ratio),
      length,
      seed,
      cents: 13,
      path: [
        [0, STAR.a],
        [0.12, STAR.e],
        [on, STAR.e],
        [on + 0.2, STAR.a],
      ],
      level: [
        [0, 0],
        [0.012, 1],
        [on, 0.85],
        [on + 0.22, 0, 2],
      ],
      breath: 0.03,
      gritDb: 8,
      crushDb: 2,
      bodyDb: -12,
      boost: 0.7,
      topHz: 9000,
    });
  return normalize(sum(one(1, "lead"), scale(one(0.5, "lead-low"), 0.6)), 0);
};

export const peelVoice =
  (from: number, span: number) =>
  (note: Note): Stereo => {
    const amount = Math.max(0, Math.min(1, (note.step - from) / span));
    const on = held(note, 0.94 + amount);
    const release = 0.04 + amount * 0.6;
    const length = seconds(on + release + 0.02);
    const vowel: Mouth = note.tag === "a" ? STAR.a : STAR.e;
    return finish(
      talk({
        frequency: snapped(hz(note.midi), length, 5 * (1 - amount), 16),
        length,
        seed: "peel",
        cents: 7 - 5 * amount,
        path: [
          [0, SHUT],
          [0.012, SHUT],
          [0.058 + amount * 0.12, vowel],
          [on, vowel],
          [on + release, between(vowel, ROUND, 0.6)],
        ],
        level: [
          [0, 0],
          [0.0015 + amount * 0.04, 1],
          [on, 1],
          [on + release, 0, 2],
        ],
        metal: { ratio: 1, index: [[0, 0.35 * (1 - amount)], [0.06, 0.1 * (1 - amount)], [on, 0]] },
        breath: 0.05 * (1 - amount),
        gritDb: 15 * (1 - amount) - 6 * amount,
        crushDb: 5 * (1 - amount),
        bodyDb: -7 + 8 * amount,
        boost: 1.15,
        topHz: 9000 - 5200 * amount,
      }),
      85,
    );
  };

export const subLine = (grid: Grid, events: readonly Said[]): Stereo => {
  const out = stereo(grid.length);
  for (const note of events) {
    const on = sec(note.len) - 0.006;
    const length = seconds(on + 0.02);
    const bent = snapped(hz(note.midi), length, 5, 10);
    const frequency = note.sway !== undefined ? unsteady(bent, note, on) : note.tag === "settle" ? settled(hz(note.midi), length, { depth: 2.6 }) : bent;
    const pure = sine(frequency, length);
    const level = adsr({ attack: 0.004, decay: 0.05, sustain: 1, release: 0.012, bend: 2 }, on, length);
    const warm = drive(scale(pure, level), { shape: "tanh", gainDb: 3, bias: 0.1, oversample: 2 });
    mixInto(out, warm, grid.sample(note.step), { gain: 0.8 * db((Math.min(1, note.vel) - 1) * 6) });
  }
  return eq(out, [{ kind: "lowCut", hz: 24, slope: 24 }]);
};

export const swell = (points: readonly Point[], length: number): Float32Array => curve(points, length);
