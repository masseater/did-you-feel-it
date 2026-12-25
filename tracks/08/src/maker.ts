import { join } from "node:path";
import {
  ask,
  at,
  byTime,
  db,
  fade,
  follow,
  highpass,
  knockAt,
  knocks,
  layer,
  loosen,
  lowpass,
  midi,
  mixInto,
  needle,
  normalize,
  playAsk,
  sample,
  scale,
  seated,
  seconds,
  SR,
  stereo,
  varispeed,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS, lean, recorded, type Lean, type Player } from "./band.ts";
import { landing } from "./crowd.ts";
import { hands, nearClap, punctual } from "./drums.ts";
import { END, FILLED, HOLES, holeEnd, KNOCKED } from "./score.ts";

const TRACK = 8;
export const LAST_QUESTION = END + 5;

export const knock: Hit[] = KNOCKED.map((bar) => knockAt(TRACK, bar));
export const fills: Hit[] = byTime(loosen(12, { unit: 0.5 }), ...FILLED.map((bar) => loosen(bar)));

const midway = ask(at(151), midi("E4"), { vel: 0.95, hold: 5 });
const last = ask(at(LAST_QUESTION), midi("E4"), { vel: 0.9, hold: 4 });
export const midwayQuestion: Note[] = midway.notes;
export const lastQuestion: Note[] = last.notes;

type Line = Hit & { until: number };
const lines: Line[] = [
  ...HOLES.map((bar): Line => ({ step: at(bar, 1.6), vel: 0.8, tag: "needle", free: true, until: holeEnd(bar) - 0.1 })),
  { ...midway.stroke, until: at(152) - 0.2 },
  { ...last.stroke, vel: 0.68, until: at(LAST_QUESTION + 2, 2) },
];
export const writing: Hit[] = byTime(lines.map(({ until: _, ...hit }) => hit));

export const knockSound = (): Stereo[] => {
  const foot = punctual(sample(join(ASSETS, "foot", "405112-0.wav")));
  return knocks({ hz: 165, from: 0.88 }).map((wood) => normalize(layer({ audio: foot }, { audio: normalize(wood, 0), gainDb: -6 }), -1));
};

const CLAPPERS = [60, 44, 32, 20, 12, 6] as const;
export const fillSound = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  events.forEach((hit, index) => {
    const people = CLAPPERS[index % CLAPPERS.length]!;
    const start = grid.sample(hit.step);
    const gain = db((hit.vel - 1) * 13);
    mixInto(out, nearClap(), start, { gain: gain * 1.1, pan: 0.12 });
    mixInto(out, hands(people, index % 2), start, { gain: gain * 0.8 });
    mixInto(out, landing(people, "fill" + String(people), { tightMs: 6 }), start, { gain: gain * 0.62 });
  });
  return out;
};

const straight = (sec: number, seed: string): Float32Array => {
  const early = seconds(0.12);
  const length = early + seconds(sec);
  const ramp = Float32Array.from({ length: 4096 }, (_, index) => index);
  const line = new Float32Array(length);
  for (let layer = 0; layer < 4; layer += 1) {
    needle(ramp, length, { seed: seed + "/" + String(layer) }).forEach((value, index) => {
      line[index]! += value;
    });
  }
  const soft = lowpass(highpass(line, 900, 12), 7000, 12);
  const level = follow(soft.map(Math.abs), 14, 14);
  const even = soft.map((value, index) => Math.tanh((value / (level[index]! + 1e-5)) * 0.42) * 0.045);
  return fade(even.slice(early), 0.003, 0.004);
};

export const writingSound = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const line of lines) {
    mixInto(out, seated(straight(grid.sec(line.until - line.step), "line" + String(line.step)), { roomDb: -9 }), grid.sample(line.step), { gain: line.vel });
  }
  return out;
};

export const asked = (grid: Grid, notes: readonly Note[], options: { darkHz: number; releaseSec: number }): Stereo =>
  playAsk(grid, notes, options.releaseSec, ({ note, semitones, heldSec, length }) => {
    const { audio, pitch } = recorded("trombone", note.midi);
    const body = varispeed(audio, semitones.map((value) => 2 ** ((note.midi - pitch + value) / 12)));
    for (let index = 0; index < length; index += 1) {
      const sec = index / SR;
      const rise = Math.min(1, sec / 0.007);
      const fall = sec < heldSec ? 1 : Math.max(0, Math.cos(((sec - heldSec) / options.releaseSec) * (Math.PI / 2))) ** 2;
      body[index]! *= rise * fall * (0.82 + 0.18 * Math.exp(-sec / 0.07));
    }
    return lowpass(body, options.darkHz, 12);
  });

type Third = { bar: number; turn: number; end: number; vel: number };
const THIRDS: readonly Third[] = [
  { bar: 93, turn: at(94, 8), end: at(94, 15), vel: 0.8 },
  { bar: END + 2, turn: at(END + 2, 8), end: at(END + 4, 4), vel: 0.9 },
];
const HELD = ["A2", "E3", "A3", "E4"] as const;
const NINTH = midi("B3");
const THIRD = midi("C#4");

export const thirds: Note[] = THIRDS.flatMap(({ bar, turn, end, vel }): Note[] => [
  ...HELD.map((name): Note => ({ step: at(bar), len: end - at(bar), midi: midi(name), vel, tag: "hold" })),
  { step: at(bar), len: turn - at(bar), midi: NINTH, vel, tag: "ninth" },
  { step: turn, len: end - turn, midi: THIRD, vel, glide: true, tag: "third" },
]);

export const thirdsSound = (grid: Grid, players: readonly Player[]): Stereo => {
  const out = stereo(grid.length);
  for (const { bar, turn, end, vel } of THIRDS) {
    const voice = (from: number, to: number, louder: number): Lean => ({ step: at(bar), turn, end, from, to, vel: vel + louder });
    for (const name of HELD) mixInto(out, lean(grid, voice(midi(name), midi(name), 0), players), 0);
    mixInto(out, scale(lean(grid, voice(NINTH, THIRD, 0.1), players), 1.25), 0);
  }
  return out;
};
