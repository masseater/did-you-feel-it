import {
  at,
  db,
  eq,
  fade,
  highpass,
  knockAt,
  knocks,
  layer,
  loosen,
  mixInto,
  needle,
  normalize,
  pitched,
  playAsk,
  rmsDb,
  scale,
  seated,
  SR,
  stereo,
  strike,
  strokes,
  sum,
  toMono,
  toStereo,
  transient,
  varispeed,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { recorded, slotOf } from "./amen.ts";
import { kickLayers, snareLayers } from "./drums.ts";
import { askStrokes, countNotes, questions } from "./music.ts";
import { LEAD_MS, led } from "./onset.ts";
import { asset, APPROACH, DROPS, EIGHTH, END, passNamed, PASSES, TRACK } from "./plan.ts";
import { passKm, RECORD_SEC_PER_BAR, recordSecAt, window, ERUPTION_BAR, KM_PER_BAR } from "./pressure.ts";
import { holeAt, HOLES, WAIT } from "./stops.ts";

const centered = (audio: Stereo): Stereo => toStereo(toMono(audio));
const lead = { offsetMs: LEAD_MS };

export const FILLS = [
  { to: APPROACH + 7, unit: 2, vel: 0.9, liftDb: 6.5 },
  { to: passNamed("B1").bar, unit: 1, vel: 1 },
  { to: passNamed("A2").bar, unit: 1, vel: 1 },
  { to: passNamed("B2").bar, unit: 2, vel: 0.92 },
  { to: DROPS[1] - 1, unit: 1, vel: 1 },
  { to: passNamed("B3").bar, unit: 1, vel: 1 },
  { to: passNamed("A4").bar, unit: 1, vel: 1 },
  { to: EIGHTH - 1, unit: 2, vel: 0.85 },
] as const;

const LANDINGS = [APPROACH + 7, DROPS[1] - 1, EIGHTH - 1];

export const loosenHits: Hit[] = [
  ...FILLS.flatMap(({ to, unit, vel }) => loosen(to, { unit, vel })),
  ...LANDINGS.map((bar): Hit => ({ step: at(bar), vel: 0.42, tag: "land" })),
].toSorted((first, second) => first.step - second.step);

const PIECES = ["A4", "C4", "Ac", "Bc", "A4", "C4"] as const;
const SLACK = 0.85;

type Loose = { hit: Hit; order: number; gap: number; liftDb: number };
const loose = (): Loose[] =>
  FILLS.flatMap(({ to, unit, vel, ...rest }) =>
    loosen(to, { unit, vel }).map((hit, order, all) => ({
      hit,
      order,
      gap: (all[order + 1]?.step ?? at(to)) - hit.step,
      liftDb: "liftDb" in rest ? rest.liftDb : 0,
    })),
  );

const scrapOf = (slot: number, steps: number, semitones: number): Stereo => {
  const source = recorded();
  const from = Math.max(0, Math.round(slot * source.step - 0.005 * SR));
  const to = from + Math.round((steps * source.step) / 2 ** (-semitones / 12));
  const cut = pitched({ left: source.audio.left.slice(from, to), right: source.audio.right.slice(from, to) }, semitones);
  const bright = eq(cut, [
    { kind: "lowCut", hz: 380, slope: 24 },
    { kind: "bell", hz: 1700, db: 2, q: 0.8 },
    { kind: "highShelf", hz: 9000, db: -3 },
  ]);
  return led(transient(bright, { attackDb: 5, sustainDb: 0 }), { searchMs: 25 });
};

const lasting = (audio: Stereo, sec: number): Stereo =>
  fade({ left: audio.left.slice(0, Math.round(sec * SR)), right: audio.right.slice(0, Math.round(sec * SR)) }, 0, Math.min(0.06, sec / 3));

export const renderLoosen = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const skin = snareLayers()[0]!;
  const floor = kickLayers()[0]!;
  const place = (audio: Stereo, hit: Hit, liftDb = 0): void =>
    mixInto(out, audio, grid.sample(hit.step) - Math.round((LEAD_MS / 1000) * SR), { gain: db((hit.vel - 1) * 22 + liftDb) });
  for (const { hit, order, gap, liftDb } of loose()) {
    const drop = -SLACK * order;
    const steps = Math.min(gap, 1.95);
    const struck = led(
      layer(
        { audio: scrapOf(slotOf(PIECES[order]!), steps, drop), gainDb: -3 },
        { audio: led(pitched(skin, drop), { searchMs: 20 }), gainDb: -1 },
      ),
      { searchMs: 25 },
    );
    place(lasting(struck, grid.sec(steps)), hit, liftDb);
    if (order === 0) place(scale(floor, db(-1)), hit);
  }
  const landed = led(layer({ audio: floor, gainDb: 0 }, { audio: scrapOf(0, 2, -3), gainDb: -9 }), { searchMs: 20, aboveHz: 500 });
  for (const hit of loosenHits) if (hit.tag === "land") place(lasting(landed, grid.sec(2)), { ...hit, vel: 0.8 });
  return out;
};

export const knockHits: Hit[] = [
  ...DROPS.map((bar) => knockAt(TRACK, bar)),
  { step: at(EIGHTH) - WAIT, vel: 0.7, tag: "touch" },
];

const decaying = (audio: Stereo, tau: number): Stereo => {
  const apply = (channel: Float32Array): Float32Array => channel.map((value, index) => value * Math.exp(-index / SR / tau));
  return { left: apply(audio.left), right: apply(audio.right) };
};

export const touched = (): Stereo => {
  const bell = led(centered(asset("chimes/hand_74.flac")), { searchMs: 40 });
  const ring = led(centered(asset("chimes/vibes_74.flac")), { searchMs: 40 });
  const finger = led(centered(knocks({ hz: 294, from: 0.2, to: 0.4 })[3]!), { searchMs: 20 });
  const mixed = layer(
    { audio: decaying(bell, 0.085), gainDb: 0 },
    { audio: decaying(highpass(ring, 1500, 12), 0.05), gainDb: 4 },
    { audio: highpass(finger, 180, 12), gainDb: -4 },
  );
  return fade(normalize({ left: mixed.left.slice(0, 0.5 * SR), right: mixed.right.slice(0, 0.5 * SR) }), 0, 0.2);
};

export const renderKnock = (grid: Grid): Stereo => scale(seated(strike(grid, knockHits, touched(), { ...lead, velocityDb: 6 }), { roomDb: -9 }), db(-3.5));

const HAND = [60, 62, 64, 66, 68, 70, 72, 74, 76, 78, 80, 81, 84, 86, 88] as const;
const closest = (list: readonly number[], midi: number): number =>
  list.reduce((best, item) => (Math.abs(item - midi) < Math.abs(best - midi) ? item : best));

const evenly = (audio: Float32Array): Float32Array => {
  const from = Math.round(0.03 * SR);
  const to = Math.round(0.3 * SR);
  let power = 0;
  for (let index = from; index < to; index += 1) power += audio[index]! ** 2;
  return scale(audio, db(-15) / Math.sqrt(power / (to - from)));
};

const bells = new Map<string, Float32Array>();
const bellOf = (name: string): Float32Array => {
  const known = bells.get(name);
  if (known !== undefined) return known;
  const made = evenly(toMono(led(centered(asset("chimes/" + name + ".flac")), { searchMs: 40 })));
  bells.set(name, made);
  return made;
};

const VIBES = [60, 64, 67, 71, 74, 77, 81] as const;

const together = (body: Float32Array, other: Float32Array, midi: number): Float32Array => {
  const from = Math.round(0.05 * SR);
  const to = Math.round(0.3 * SR);
  const period = SR / (440 * 2 ** ((midi - 69) / 12));
  let best = { lag: 0, total: Number.NEGATIVE_INFINITY };
  for (let lag = 0; lag < period; lag += 1) {
    let total = 0;
    for (let index = from; index < to; index += 1) total += (body[index] ?? 0) * (other[index + lag] ?? 0);
    if (total > best.total) best = { lag, total };
  }
  return other.subarray(best.lag);
};

const questionOf = (grid: Grid, notes: readonly Note[]): Stereo =>
  playAsk(
    grid,
    notes,
    3.4,
    ({ note, semitones, heldSec, length }) => {
      const long = semitones[length - 1]! < -1;
      const speeds = (zone: number): Float32Array => semitones.map((value) => 2 ** ((note.midi - zone + value) / 12));
      const hand = closest(HAND, note.midi);
      const vibe = closest(VIBES, note.midi);
      const chime = varispeed(bellOf("hand_" + String(hand)), speeds(hand));
      const metal = together(chime, varispeed(bellOf("vibes_" + String(vibe)), speeds(vibe)), note.midi);
      const out = new Float32Array(length);
      const release = long ? 3.2 : 0.09;
      for (let index = 0; index < length; index += 1) {
        const sec = index / SR;
        const left = sec < heldSec ? 1 : Math.max(0, 1 - (sec - heldSec) / release) ** 2;
        out[index] = ((chime[index] ?? 0) * 0.62 + (metal[index] ?? 0) * 0.5) * left;
      }
      return fade(out, 0, 0.01);
    },
    { depth: 0.5 },
  );

export const renderAsk = (grid: Grid): Stereo =>
  sum(
    stereo(grid.length),
    ...questions
      .filter(({ notes }) => grid.sample(notes[0]!.step) >= 0 && grid.sample(notes[0]!.step) < grid.length)
      .map(({ notes, unit, rmsDb: target }) => {
        const heard = seated(questionOf(grid, notes), { roomDb: -8 });
        const from = Math.max(0, grid.sample(notes[0]!.step));
        const to = Math.min(grid.length, grid.sample(notes[0]!.step + unit * 10));
        return scale(heard, db(target - rmsDb(heard, from, to)));
      }),
  );

const COUNTED = 0.15;
const LAST_COUNTED = 0.55;
const HELD_COUNTED = 0.12;

const countBell = (midi: number, ringSec: number, tau: number): Stereo => {
  const hand = closest([...HAND, 90, 92], midi);
  const vibe = closest([...VIBES, 84, 88], midi);
  const chime = pitched(bellOf("hand_" + String(hand)), midi - hand);
  const metal = together(chime, pitched(bellOf("vibes_" + String(vibe)), midi - vibe), midi);
  const length = Math.round((ringSec + 0.2) * SR);
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const left = sec < ringSec ? 1 : Math.max(0, 1 - (sec - ringSec) / 0.2) ** 2;
    out[index] = ((chime[index] ?? 0) * 0.7 + (metal[index] ?? 0) * 0.5) * left * Math.exp(-sec / tau);
  }
  let power = 0;
  const heardTo = Math.round(0.12 * SR);
  for (let index = 0; index < heardTo; index += 1) power += out[index]! ** 2;
  return toStereo(scale(fade(out, 0, 0.02), db(-15 + (91 - midi) * 0.35) / Math.sqrt(power / heardTo)));
};

export const renderCount = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const note of countNotes) {
    const start = grid.sample(note.step) - Math.round((LEAD_MS / 1000) * SR);
    if (start > grid.length || start < -4 * SR) continue;
    const last = note.len > 4;
    const tau = !last ? COUNTED : holeAt(note.step + 2) === undefined ? LAST_COUNTED : HELD_COUNTED;
    mixInto(out, countBell(note.midi, grid.sec(note.len), tau), start, { gain: note.vel });
  }
  return seated(out, { roomDb: -9 });
};

const lineAt = (bar: number): Hit => ({ step: at(bar), vel: 0.35, tag: "line" });
export const needleHits: Hit[] = [
  lineAt(0),
  ...HOLES.map(({ bar }): Hit => ({ step: at(bar, 1.6), vel: 0.95, tag: "needle", free: true })),
  ...askStrokes,
  lineAt(EIGHTH),
].toSorted((first, second) => first.step - second.step);

const arrivalSec = (pass: number): number => recordSecAt(ERUPTION_BAR + passKm(pass) / KM_PER_BAR);

export const renderNeedle = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const write = (motion: Float32Array, from: number, to: number, gain: number, options: { exponent: number; floor: number }): void => {
    const start = grid.sample(from);
    const length = grid.sample(to) - start;
    if (start > grid.length || start + length + SR < 0) return;
    const drawn = fade(needle(motion, length, { seed: "05/" + String(from), ...options }), 0.004, 0.03);
    const tail = new Float32Array(length + SR);
    tail.set(drawn);
    mixInto(out, seated(tail, { roomDb: -10 }), start, { gain });
  };
  write(window(recordSecAt(0), 12 * RECORD_SEC_PER_BAR), at(0), at(12), 0.2, { exponent: 0.8, floor: 0.05 });
  HOLES.forEach(({ bar, until }) => {
    const pass = PASSES.findLast((item) => bar >= item.bar)!;
    write(window(arrivalSec(pass.index) - 400, until > 6 ? 5400 : 2400), at(bar, 1.6), at(bar, until + 0.7), 1.6, { exponent: 0.45, floor: 0.08 });
  });
  write(window(recordSecAt(EIGHTH), 7.6 * RECORD_SEC_PER_BAR), at(EIGHTH), at(END) - 6, 0.32, { exponent: 0.8, floor: 0.08 });
  const pool = strokes({ from: 0.5, to: 0.75 });
  askStrokes.forEach((hit, index) => mixInto(out, seated(pool[(index * 7 + 3) % pool.length]!, { roomDb: -10 }), grid.sample(hit.step), { gain: 0.34 * hit.vel }));
  return out;
};
