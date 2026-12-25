import {
  at,
  automate,
  db,
  eq,
  fade,
  highpass,
  loopTo,
  loudness,
  lowpass,
  mixInto,
  normalize,
  playAsk,
  playZones,
  reverse,
  sample,
  scale,
  seconds,
  settle,
  slice,
  SR,
  stereo,
  sum,
  toStereo,
  trimStart,
  varispeed,
  width,
  type Hit,
  type Note,
  type Stereo,
  type Zone,
} from "../../../common/src/index.ts";
import { buildCrash } from "./kit.ts";
import { BAR, grid, pitch, SAMPLES, TUNE_SEMITONES } from "./plan.ts";
import { screamAt } from "./quake.ts";
import { renderLandings } from "./tremor.ts";

const zones = (folder: string, list: ReadonlyArray<readonly [midi: number, name: string]>, skipSec: number, longestSec: number): Zone[] =>
  list.map(([midi, name]) => {
    const audio = trimStart(sample(SAMPLES + folder + "/" + name + ".wav"), -42, 1);
    const started = fade(slice(audio, seconds(skipSec), Math.min(audio.left.length, seconds(skipSec + longestSec))), 0, 0.2);
    const loud = loudness(slice(started, 0, seconds(2.5))).integrated;
    return { midi, audio: scale(started, db(-20 - loud)) };
  });

const tuned = (list: readonly Note[]): Note[] => list.map((note) => ({ ...note, midi: note.midi + TUNE_SEMITONES }));

const CELLO = [[47, "cello-B1"], [50, "cello-D2"], [53, "cello-F2"], [57, "cello-A2"], [60, "cello-C3"], [64, "cello-E3"]] as const;
const VIOLA = [[52, "viola-E2"], [55, "viola-G2"], [59, "viola-B2"], [62, "viola-D3"], [65, "viola-F3"], [69, "viola-A3"]] as const;
const VIOLIN = [
  [62, "violin-D3"],
  [66, "violin-Fs3"],
  [69, "violin-A3"],
  [72, "violin-C4"],
  [76, "violin-E4"],
  [79, "violin-G4"],
  [83, "violin-B4"],
  [86, "violin-D5"],
] as const;
const PIANO = [[60, "C4-mf"], [67, "G4-mf"], [72, "C5-mf"], [79, "G5-mf"]] as const;

const swell = automate(grid, [
  [at(BAR.break), 0.16],
  [at(BAR.break + 4), 0.42, -1],
  [at(80), 0.6],
  [at(88), 0.8],
  [at(BAR.build2), 0.72],
  [at(100), 1.15],
  [at(106), 1.75],
]);

const opening = automate(grid, [
  [at(BAR.break), 1100],
  [at(76), 3200],
  [at(88), 9000],
  [at(BAR.build2), 4200],
  [at(106), 15000, -1],
]);

const drawn = (list: readonly Note[], slowness: number): Stereo => {
  const low = playZones(grid, list, zones("strings", CELLO, 0.12, 4.4), { attackSec: 0.22 * slowness, releaseSec: 0.55 * slowness, pan: ({ midi }) => 0.45 - (midi - 54) * 0.02 });
  const middle = playZones(grid, list, zones("strings", VIOLA, 0.12, 4.4), { attackSec: 0.3 * slowness, releaseSec: 0.6 * slowness, pan: ({ midi }) => -0.5 + (midi - 54) * 0.03 });
  return sum(low, scale(middle, db(1)));
};

export const renderStrings = (list: readonly Note[]): Stereo => {
  const notes = tuned(list);
  const turn = at(BAR.build2);
  const players = eq(width(sum(drawn(notes.filter(({ step }) => step < turn), 1), drawn(notes.filter(({ step }) => step >= turn), 0.25)), 0.62), [
    { kind: "lowCut", hz: 140 },
    { kind: "bell", hz: 480, db: -3, q: 0.8 },
    { kind: "highShelf", hz: 2200, db: 7 },
  ]);
  return scale(lowpass(players, opening, 12), swell);
};

const nearest = (pool: readonly Zone[], midi: number): Zone =>
  pool.reduce((best, zone) => (Math.abs(zone.midi - midi) < Math.abs(best.midi - midi) ? zone : best));

const bend = (zone: Zone, midi: number, semitones: Float32Array): Stereo =>
  varispeed(zone.audio, semitones.map((value) => 2 ** ((midi + TUNE_SEMITONES - zone.midi + value) / 12)));

const SHAKE = 0.9;

export const renderViolins = (list: readonly Note[]): Stereo => {
  const pool = zones("strings", VIOLIN, 0.1, 5.6);
  const played = stereo(grid.length);
  list.forEach((note, index) => {
    const length = seconds(grid.sec(note.len) + 0.7);
    const bowed = bend(nearest(pool, note.midi), note.midi, settle(length, { depth: SHAKE, delaySec: 0.12 }));
    mixInto(played, fade(bowed, 0.16, 0.7), grid.sample(note.step), { gain: note.vel, pan: index % 2 === 0 ? -0.3 : 0.25 });
  });
  return scale(lowpass(eq(played, [{ kind: "lowCut", hz: 300 }, { kind: "bell", hz: 2600, db: 2, q: 0.8 }]), opening, 12), swell);
};

export const renderBowedAsk = (list: readonly Note[]): Stereo => {
  const pool = zones("strings", VIOLIN, 0.1, 4);
  const played = playAsk(grid, list, 0.5, ({ note, semitones }) => fade(bend(nearest(pool, note.midi), note.midi, semitones), 0.035, 0.45));
  return eq(played, [{ kind: "lowCut", hz: 220 }, { kind: "bell", hz: 2400, db: 2.5, q: 0.8 }]);
};

export const renderKeys = (list: readonly Note[]): Stereo => {
  const played = playZones(grid, tuned(list), zones("keys", PIANO, 0, 2.6), { attackSec: 0.0005, releaseSec: 0.35, velocityDb: 18, pan: ({ midi }) => (midi - 76) * 0.03 });
  return eq(width(played, 0.45), [
    { kind: "lowCut", hz: 170 },
    { kind: "bell", hz: 420, db: -2.5, q: 1 },
    { kind: "highShelf", hz: 3500, db: 4 },
  ]);
};

const paired = (first: Float32Array, second: Float32Array): Stereo => {
  const length = Math.min(first.length, second.length);
  const out = stereo(length);
  for (let index = 0; index < length; index += 1) {
    out.left[index] = first[index]! + second[index]! * 0.3;
    out.right[index] = second[index]! + first[index]! * 0.3;
  }
  return out;
};

export const renderGround = (): Stereo => {
  const out = stereo(grid.length);
  const near = normalize(highpass(screamAt("scream.wav", 22.651, 60, 380), 70, 24), -6);
  const far = normalize(highpass(screamAt("scream-rdn.wav", 22.651, 60, 380), 70, 24), -6);
  const bed = paired(near, far);
  const place = (fromBar: number, toBar: number, gainDb: number): void => {
    const length = grid.sample(at(toBar)) - grid.sample(at(fromBar));
    mixInto(out, fade(loopTo(bed, length, 1.2), 1.5, 1), grid.sample(at(fromBar)), { gain: db(gainDb) });
  };
  place(BAR.cold, BAR.build1, -8);
  place(BAR.break, BAR.build2, 0);
  place(164, BAR.end, -4);
  return out;
};

export const impacts: Hit[] = [
  { step: at(4), vel: 1, tag: "boom" },
  { step: at(20), vel: 0.85, tag: "boom" },
  { step: at(36), vel: 1, tag: "drop" },
  { step: at(52), vel: 0.8, tag: "drop" },
  { step: at(68), vel: 1, tag: "fall" },
  { step: at(92), vel: 0.6, tag: "boom" },
  { step: at(108), vel: 1, tag: "drop" },
  { step: at(124), vel: 0.9, tag: "drop" },
  { step: at(140), vel: 0.9, tag: "drop" },
  { step: at(148), vel: 1, tag: "drop" },
  { step: at(156), vel: 0.8, tag: "fall" },
];

const falling = (): Stereo => {
  const length = seconds(2.6);
  const out = new Float32Array(length);
  let phase = 0;
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    phase += (pitch(35) * 0.5 ** (sec / 1.5)) / SR;
    out[index] = Math.tanh(1.8 * Math.sin(2 * Math.PI * phase)) * Math.exp(-sec / 0.95) * Math.min(1, sec / 0.004);
  }
  return toStereo(fade(out, 0, 0.3));
};

export const renderImpacts = (): Stereo => {
  const out = stereo(grid.length);
  const boom = renderLandings();
  const bright = eq(boom, [{ kind: "lowCut", hz: 105, slope: 24 }, { kind: "highShelf", hz: 2500, db: 6 }]);
  const drop = falling();
  for (const { step, vel, tag } of impacts) {
    const start = grid.sample(step);
    if (tag === "drop") mixInto(out, bright, start, { gain: vel });
    else mixInto(out, boom, start, { gain: vel });
    if (tag === "fall") mixInto(out, drop, start, { gain: vel * 0.8 });
  }
  return out;
};

export const swells: Hit[] = [12, 20, 52, 124, 140, 148, 156].map((bar) => ({
  step: at(bar) - 8,
  vel: bar === 12 || bar === 140 || bar === 156 ? 0.7 : 1,
  tag: "into-" + String(bar),
}));

export const renderSwells = (): Stereo => {
  const out = stereo(grid.length);
  const cymbal = width(reverse(slice(buildCrash(1), 0, seconds(1.5))), 1.3);
  const shaped = scale(cymbal, Float32Array.from({ length: cymbal.left.length }, (_, index) => (index / cymbal.left.length) ** 1.6));
  for (const { step, vel } of swells) mixInto(out, fade(shaped, 0, 0.004), grid.sample(step + 8) - shaped.left.length, { gain: vel });
  return out;
};
