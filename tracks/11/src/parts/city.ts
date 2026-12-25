import {
  at,
  automate,
  drive,
  eq,
  fade,
  gained,
  highpass,
  lowpass,
  mixInto,
  pitched,
  readAudio,
  reverb,
  reverse,
  scale,
  slice,
  seconds,
  stereo,
  strongestHz,
  sum,
  toMono,
  toStereo,
  varispeed,
  voiceLine,
  width,
  hz,
  midi,
  type Part,
  type Stereo,
} from "../../../../common/src/index.ts";
import { ARRIVAL, ASK_BAR, BRIDGE, CHANT, DROP1, DROP2, DROP3, LAST, MONDAY, PRE2, ROLL1, SILENCE, STEPS, STOP, VERSE2, WEEK1, WEEK2 } from "../form.ts";
import { asset, ASSETS, excerpt, field, lay, levelled, onsetMs } from "../tools.ts";

const record = (length: number): Stereo => {
  const audio = readAudio(ASSETS + "ground/ground.flac");
  const out = stereo(length);
  mixInto(out, slice(audio, 0, Math.min(length, audio.left.length)), 0);
  return out;
};

type Scene = { name: string; from: number; bar: number; bars: number; rms: number };
const SCENES: readonly Scene[] = [
  { name: "gates", from: 21, bar: 0, bars: 5, rms: -25 },
  { name: "crossing", from: 30, bar: 0, bars: 5, rms: -29 },
  { name: "corridor", from: 6, bar: 7, bars: 5, rms: -27 },
  { name: "crossing", from: 52, bar: 7, bars: 5, rms: -30 },
  { name: "gates", from: 64, bar: 14, bars: 5, rms: -30 },
  { name: "train", from: 18, bar: 21, bars: 5, rms: -29 },
  { name: "crossing", from: 80, bar: 28, bars: 5, rms: -30 },
  { name: "crossing", from: 12, bar: STEPS + 4, bars: 4, rms: -31 },
  { name: "gates", from: 40, bar: DROP3 + 1, bars: 6, rms: -27 },
  { name: "crossing", from: 60, bar: DROP3 + 8, bars: 5, rms: -28 },
  { name: "corridor", from: 20, bar: CHANT, bars: 3, rms: -29 },
  { name: "gates", from: 80, bar: WEEK1, bars: 5, rms: -26 },
  { name: "train", from: 30, bar: WEEK2, bars: 5, rms: -26 },
  { name: "gates", from: 21, bar: LAST, bars: 4, rms: -29 },
  { name: "crossing", from: 30, bar: LAST, bars: 4, rms: -31 },
];
const WEEKENDS = [5, 12, 19, 26, 33, CHANT + 3, WEEK1 + 5, WEEK2 + 5] as const;

const QUAKES: ReadonlyArray<{ name: string; bar: number; gainDb: number; cutHz: number }> = [
  { name: "kuril-0325", bar: 44, gainDb: -15, cutHz: 180 },
  { name: "chile-0603", bar: 114, gainDb: -3, cutHz: 34 },
  { name: "amami-0613", bar: 124, gainDb: -3, cutHz: 34 },
  { name: "kermadec-0618", bar: 129, gainDb: -7, cutHz: 34 },
  { name: "oaxaca-0623", bar: 134, gainDb: -8, cutHz: 34 },
  { name: "alaska-0722", bar: 163, gainDb: -13, cutHz: 180 },
];

const boiling = (grid: { barSec: number }): Stereo => {
  const source = field("kettle-whistle");
  const length = 7 * grid.barSec;
  const from = 13.3;
  const whistle = strongestHz(slice(source, seconds(from + length - 2.5), seconds(from + length - 0.5)), 2000, 4000);
  const turn = 12 * Math.log2(hz(midi("F7")) / whistle);
  const ratio = 2 ** (turn / 12);
  return fade(slice(pitched(slice(source, seconds(from), seconds(from + length * ratio + 0.2)), turn), 0, seconds(length)), 0.6, 0.012);
};

export const city: Record<string, Part> = {
  ground: {
    stem: "ground",
    kind: "fx",
    render: ({ grid }) => {
      const level = automate(grid, [
        [at(0), 0.55],
        [at(14), 0.42],
        [at(34, 12), 0.42],
        [at(35), 1.25],
        [at(41, 15), 1.25],
        [at(42, 13), 0.9],
        [at(42, 14), 0],
        [at(ROLL1 + 14), 0],
        [at(ROLL1 + 14, 1), 0.5],
        [at(VERSE2), 0.3],
        [at(PRE2 + 7, 13), 0.55],
        [at(PRE2 + 7, 14), 0],
        [at(BRIDGE), 0],
        [at(BRIDGE, 1), 0.45],
        [at(STEPS), 0.4],
        [at(SILENCE) - 1, 0.9],
        [at(SILENCE), 1.35],
        [at(SILENCE, 12), 1.35],
        [at(SILENCE, 13.4), 0],
        [at(CHANT), 0],
        [at(CHANT, 1), 0.4],
        [at(CHANT + 4, 13), 0.5],
        [at(CHANT + 4, 14), 0],
        [at(LAST), 0],
        [at(LAST, 2), 0.42],
        [at(ASK_BAR - 1), 0.4],
        [at(ASK_BAR), 0],
        [at(ARRIVAL), 0],
        [at(MONDAY), 0.36],
        [at(MONDAY + 2), 0],
      ]);
      return scale(eq(record(grid.length), [{ kind: "lowCut", hz: 120, slope: 12 }]), level);
    },
  },
  quakes: {
    stem: "quakes",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      for (const { name, bar, gainDb, cutHz } of QUAKES) {
        const audio = highpass(readAudio(ASSETS + "quake/" + name + ".wav"), cutHz, 24);
        const mono = drive(toStereo(toMono(audio)), { shape: "tube", gainDb: 6, trimDb: -5 });
        const air = width(reverb(highpass(mono, 160, 12), { decaySec: 2.4, size: 1.4, preDelayMs: 12, dampHz: 3600, lowCutHz: 200 }), 1.3);
        mixInto(out, sum(mono, gained(air, -8)), grid.sample(at(bar)), { gain: 10 ** (gainDb / 20) });
      }
      return out;
    },
  },
  street: {
    stem: "city",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      for (const scene of SCENES) {
        const cut = levelled(excerpt(field(scene.name), scene.from, scene.bars * grid.barSec, 0.03, 0.09), scene.rms);
        mixInto(out, highpass(cut, 160, 24), grid.sample(at(scene.bar)));
      }
      return width(out, 1.3);
    },
  },
  room: {
    stem: "room",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      WEEKENDS.forEach((bar, index) => {
        const cut = levelled(excerpt(field("garden"), 3 + index * 6, 2 * grid.barSec + 0.1, 0.12, 0.12), -37);
        mixInto(out, highpass(cut, 300, 24), grid.sample(at(bar)));
      });
      const shut = levelled(excerpt(field("window-closed"), 40, 8 * grid.barSec, 0.02, 0.01), -41);
      mixInto(out, highpass(shut, 90, 24), grid.sample(at(STOP)));
      const evening = levelled(excerpt(field("window-closed"), 60, 23.4 * grid.barSec, 0.4, 0.05), -44);
      mixInto(out, highpass(evening, 90, 24), grid.sample(at(VERSE2)));
      const opened = levelled(excerpt(field("window-open"), 20, 0.85 * grid.barSec, 0.35, 0.02), -34);
      mixInto(out, highpass(opened, 120, 24), grid.sample(at(PRE2 + 7)));
      const waiting = levelled(excerpt(field("garden"), 50, 15.5 * grid.barSec, 1.5, 0.6), -41);
      mixInto(out, highpass(waiting, 300, 24), grid.sample(at(BRIDGE)));
      return out;
    },
  },
  survey: {
    stem: "calls",
    kind: "fx",
    render: ({ grid }) =>
      lay(grid, [
        { step: at(12, 1), audio: voiceLine("what-was-your-situation-during-the-earthquake"), gainDb: -3 },
        { step: at(STOP + 5, 13), audio: voiceLine("inside-a-building"), gainDb: -2 },
        { step: at(ROLL1 + 14, 13), audio: voiceLine("did-others-nearby-feel-it"), gainDb: -2 },
        { step: at(BRIDGE + 4, 1), audio: voiceLine("did-you-hear-creaking-or-other-noises"), gainDb: -3 },
      ]),
  },
  slam: {
    stem: "fx",
    kind: "fx",
    render: ({ grid }) => {
      const door = asset("home/door");
      const shut = sum(door, gained(asset("home/cupboard"), -4));
      const dry = lay(grid, [{ step: at(STOP) - onsetMs(door) / 1000 / grid.stepSec, audio: shut, gainDb: -4 }]);
      return sum(dry, gained(reverb(dry, { decaySec: 1.4, size: 0.9, preDelayMs: 4, dampHz: 3800, lowCutHz: 120 }), -10));
    },
  },
  window: {
    stem: "fx",
    kind: "fx",
    render: ({ grid }) => {
      const slide = levelled(excerpt(field("window"), 0.35, 0.95 * grid.barSec - 0.12, 0.02, 0.06), -24);
      return lay(grid, [{ step: at(PRE2 + 7, 2), audio: highpass(slide, 140, 12), pan: 0.35 }]);
    },
  },
  kettle: {
    stem: "kettle",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      mixInto(out, highpass(boiling(grid), 200, 12), grid.sample(at(PRE2)));
      return out;
    },
  },
  impact: {
    stem: "fx",
    kind: "fx",
    render: ({ grid }) => {
      const fall = varispeed(lowpass(asset("drop/impact"), 5200, 12), 0.75);
      const breathIn = reverse(fade(slice(asset("drop/crash-1"), 0, seconds(1.2)), 0, 0.6));
      const out = lay(grid, [
        { step: at(DROP1), audio: fall, gainDb: -12 },
        { step: at(ROLL1), audio: fall, gainDb: -15 },
        { step: at(DROP2), audio: fall, gainDb: -11 },
        { step: at(DROP3), audio: fall, gainDb: -10 },
        { step: at(WEEK1), audio: fall, gainDb: -10 },
        { step: at(WEEK2), audio: fall, gainDb: -14 },
      ]);
      for (const bar of [ROLL1, ROLL1 + 8, DROP2 + 8, DROP3 + 8, SILENCE, WEEK2]) {
        mixInto(out, highpass(breathIn, 900, 12), grid.sample(at(bar)) - breathIn.left.length, { gain: bar === SILENCE ? 0.24 : 0.14 });
      }
      return out;
    },
  },
};

