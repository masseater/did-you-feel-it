import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  at,
  clamp,
  curve,
  db,
  echo,
  eq,
  fade,
  highpass,
  hz,
  knocks,
  lengthOf,
  lowpass,
  midi,
  mixInto,
  needle,
  normalize,
  pitched,
  random,
  reverse,
  sample,
  scale,
  seated,
  seconds,
  slice,
  SR,
  stereo,
  strokes,
  sum,
  svf,
  toMono,
  voiceLine,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import type { Line } from "./harmony.ts";
import { plucked, windowOf } from "./instruments.ts";

const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));
const asset = (id: string): Stereo => sample(ASSETS + id + ".flac");

type Detection = readonly [step: number, latitude: number, longitude: number, energy: number];

const detections = (): Detection[] => JSON.parse(readFileSync(ASSETS + "tremor/detections.json", "utf8")) as Detection[];

const LADDERS: ReadonlyArray<readonly [untilBar: number, notes: string]> = [
  [2, "A4 C5 F5 A5 C6 F6 A6 C7"],
  [25, "G4 A4 C5 D5 E5 G5 A5 C6 D6 E6 G6 A6 C7"],
  [29, "G4 A4 D5 E5 G5 A5 D6 E6 G6 A6 D7"],
  [32, "A4 B4 E5 A5 B5 E6 A6 B6"],
];

const ladders = LADDERS.map(([until, names]) => ({ until, notes: names.split(" ").map(midi) }));

const SOUTH = 47.2;
const NORTH = 49.1;

export const playGrains = (grid: Grid, fromBar: number, bars: number): Stereo => {
  const out = stereo(grid.length);
  const source = random("04/grains");
  const shaped = new Map<string, Float32Array>();
  const grainOf = (note: number, strength: number): Float32Array => {
    const name = String(note) + "/" + String(strength);
    const known = shaped.get(name);
    if (known !== undefined) return known;
    const frequency = hz(note);
    const decay = 0.025 + 0.09 * strength ** 2;
    const length = seconds(decay * 5);
    const grain = plucked(frequency, length, decay);
    const upper = plucked(frequency * 6.27 > 18000 ? frequency * 2 : frequency * 6.27, length, decay * 0.22);
    for (let index = 0; index < length; index += 1) grain[index]! += upper[index]! * 0.16;
    shaped.set(name, grain);
    return grain;
  };
  for (const [step, latitude, , energy] of detections()) {
    if (step >= bars * 16) continue;
    const ladder = (ladders.find(({ until }) => step < until * 16) ?? ladders.at(-1))?.notes ?? [];
    const north = clamp((latitude - SOUTH) / (NORTH - SOUTH), 0, 1);
    const note = ladder[Math.min(ladder.length - 1, Math.floor(north * ladder.length))] ?? 72;
    const strength = clamp(Math.log10(energy / 20000) / 2, 0, 1);
    mixInto(out, grainOf(note, Math.round(strength * 24) / 24), grid.sample(at(fromBar) + step), {
      gain: 0.5 * db(-34 * (1 - strength) ** 1.25),
      pan: clamp((north - 0.5) * 1.7 + source.range(-0.12, 0.12), -0.9, 0.9),
    });
  }
  return lowpass(highpass(out, 320, 12), 9000, 12);
};

type Region = readonly [fromStep: number, toStep: number, recordSec: number, levels: ReadonlyArray<readonly [step: number, levelDb: number]>];

const REGIONS: readonly Region[] = [
  [at(0), at(14), 22, [[at(0), -7], [at(3), -9], [at(9), -22], [at(14), -50]]],
  [at(20), at(30, 2), 6, [[at(20), -46], [at(26), -20], [at(29, 14), -5], [at(30, 2), -30]]],
  [at(78), at(110, 2), 0, [[at(78), -24], [at(80), 0], [at(84), -5], [at(92), -7], [at(100), -9], [at(106), -3], [at(109, 14), 1], [at(110, 2), -30]]],
  [at(168), at(176), 30, [[at(168), -40], [at(175, 14), -10], [at(176), -30]]],
  [at(184), at(192, 40), 12, [[at(184), -28], [at(187), -14], [at(190), -18], [at(192, 40), -50]]],
];

const placed = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const west = toMono(asset("tremor/west"));
  const center = toMono(asset("tremor/center"));
  const east = toMono(asset("tremor/east"));
  for (const [from, to, recordSec, levels] of REGIONS) {
    const start = grid.sample(from);
    const length = Math.min(grid.length, grid.sample(to)) - start;
    const level = curve(levels.map(([step, levelDb]) => [grid.sec(step - from), levelDb] as const), length).map((value) => db(value));
    const cut = (record: Float32Array): Float32Array => scale(record.slice(seconds(recordSec), seconds(recordSec) + length), level.subarray(0, Math.min(length, record.length - seconds(recordSec))));
    mixInto(out, cut(west), start, { gain: 0.8, pan: -0.85 });
    mixInto(out, cut(center), start, { gain: 0.75 });
    mixInto(out, cut(east), start, { gain: 0.8, pan: 0.85 });
  }
  return out;
};

export const playRecord = (grid: Grid): Stereo => eq(placed(grid), [{ kind: "lowCut", hz: 170, slope: 24 }, { kind: "bell", hz: 520, db: -2, q: 0.8 }]);

const smooth = (amount: number): number => {
  const held = clamp(amount, 0, 1);
  return held * held * (3 - 2 * held);
};

const voicePath = (grid: Grid, lines: readonly Line[], octave: number): Float32Array => {
  const out = new Float32Array(grid.length);
  let previous = lines[0]?.midi ?? 60;
  lines.forEach((line, index) => {
    const start = index === 0 ? 0 : grid.sample(line.step);
    const next = lines[index + 1];
    const end = next === undefined ? grid.length : grid.sample(next.step);
    const slide = line.tag === "slip" ? seconds(grid.sec(12)) : seconds(0.2);
    for (let place = start; place < end; place += 1) {
      out[place] = hz(previous + (line.midi - previous) * smooth((place - start) / slide) + 12 * octave);
    }
    previous = line.midi;
  });
  return out;
};

export const playSinging = (grid: Grid, voices: ReadonlyArray<readonly Line[]>): Stereo => {
  const record = placed(grid);
  const out = stereo(grid.length);
  const pans = [0, -0.5, 0.45, 0.1];
  for (const [fromStep, toStep] of REGIONS) {
    const from = grid.sample(fromStep);
    const to = Math.min(grid.length, grid.sample(toStep));
    const heard = slice(record, from, to);
    const edges = windowOf(grid, [[fromStep, toStep]]).slice(from, to);
    voices.forEach((lines, voice) => {
      for (const octave of [0, 1]) {
        const path = voicePath(grid, lines, octave).slice(from, to);
        const source = voice % 2 === 0 ? heard.left : heard.right;
        const rung = svf(svf(source, "band", path, 28), "band", path, 18);
        const place = clamp((pans[voice] ?? 0) * (octave === 0 ? 1 : -1.4), -0.9, 0.9);
        mixInto(out, scale(rung, edges), from, { gain: octave === 0 ? 1.5 : 2.2, pan: place });
      }
    });
  }
  return highpass(out, 190, 12);
};

const recordSlice = (fromSec: number, realSec: number, speed: number): Float32Array => {
  const record = toMono(asset("tremor/center"));
  const from = seconds(fromSec);
  return record.slice(from, from + seconds((realSec * speed) / 150));
};

export const playNeedle = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const pool = strokes({ from: 0.35, to: 0.7 });
  events.forEach((hit, index) => {
    const stroke = pool[(index * 7) % pool.length];
    if (stroke !== undefined) mixInto(out, seated(normalize(stroke, -3), { roomDb: -9 }), grid.sample(hit.step), { gain: (hit.tag === "needle" ? 0.56 : 0.42) * hit.vel });
  });
  const writing = (fromStep: number, sec: number, recordSec: number, levels: ReadonlyArray<readonly [sec: number, level: number]>): void => {
    const drawn = needle(recordSlice(recordSec, sec, 2.6), seconds(sec), { seed: "04/needle/" + String(fromStep), exponent: 0.8, floor: 0.015 });
    mixInto(out, seated(scale(normalize(drawn, -3), curve(levels.map(([time, level]) => [time, level] as const), seconds(sec))), { roomDb: -9 }), grid.sample(fromStep));
  };
  writing(at(0), 5.4, 24, [[0, 0.2], [3, 0.16], [5.4, 0]]);
  writing(at(80), 11, 2, [[0, 0.22], [6, 0.18], [11, 0]]);
  writing(at(190, 10), 6.4, 14, [[0, 0.3], [2.5, 0.24], [5.2, 0.07], [6.4, 0]]);
  return highpass(out, 380, 12);
};

export const playKnock = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const strings = [52, 56, 59, 64, 68];
  const hand = knocks({ hz: 190, from: 0.55 });
  events.forEach((hit, index) => {
    const touch = stereo(seconds(0.9));
    strings.forEach((string, order) => {
      const steel = slice(asset("steel/" + String(string)), 0, seconds(0.8));
      const bar = scale(highpass(pitched(steel, 12), 900, 12), curve([[0, 1], [0.03, 0.4], [0.35, 0.05], [0.8, 0]], lengthOf(pitched(steel, 12))));
      mixInto(touch, bar, seconds(order * 0.0007), { gain: 0.16, pan: (order - 2) * 0.12 });
    });
    const wood = hand[(index * 5 + 3) % Math.max(1, hand.length)];
    if (wood !== undefined) mixInto(touch, normalize(wood, -1), 0, { gain: 0.5 });
    mixInto(out, seated(touch, { roomDb: -6 }), grid.sample(hit.step), { gain: 0.9 * hit.vel });
  });
  return out;
};

type Breath = readonly [step: number, id: string, gainDb: number, pan: number];

const sleeping = (fromBar: number, toBar: number, gainDb: number): Breath[] =>
  Array.from({ length: Math.floor((toBar - fromBar) / 4) }, (_, turn): Breath[] => {
    const take = String((turn % 4) + 1);
    return [
      [at(fromBar + turn * 4, 1), "in-" + take, gainDb, 0.22],
      [at(fromBar + turn * 4 + 1, 6), "out-" + take, gainDb - 1, 0.3],
    ];
  }).flat();

const BREATHS: readonly Breath[] = [...sleeping(0, 16, -17), ...sleeping(16, 28, -21), ...sleeping(80, 104, -17), ...sleeping(180, 192, -16)];

export const playBreath = (grid: Grid, drops: readonly number[]): Stereo => {
  const out = stereo(grid.length);
  for (const [step, id, gainDb, pan] of BREATHS) mixInto(out, asset("breath/" + id), grid.sample(step), { gain: db(gainDb), pan });
  drops.forEach((bar, index) => {
    const inhale = asset("breath/in-" + String(index + 2));
    const wanted = seconds(grid.sec(8));
    const from = Math.max(0, lengthOf(inhale) - seconds(0.42) - wanted);
    const cut = fade(slice(inhale, from, from + wanted), 0.35, 0.05);
    mixInto(out, cut, grid.sample(at(bar) - 8.6), { gain: db(-15), pan: 0.1 });
  });
  return eq(out, [{ kind: "lowCut", hz: 260, slope: 12 }, { kind: "highShelf", hz: 3500, db: 5 }]);
};

const waves = (grid: Grid): Float32Array => {
  const out = new Float32Array(grid.length);
  for (let index = 0; index < grid.length; index += 1) {
    const day = index / SR / grid.barSec;
    const level = 0.78 * Math.cos(2 * Math.PI * (day * 2 - 0.375)) + 0.22 * Math.cos(2 * Math.PI * (day - 0.1875));
    out[index] = db(5.5 * level);
  }
  return out;
};

export const playOcean = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const lay = (id: string, fromStep: number, toStep: number, sourceSec: number, levels: ReadonlyArray<readonly [step: number, levelDb: number]>): void => {
    const start = grid.sample(fromStep);
    const source = asset(id);
    const length = Math.min(grid.sample(toStep) - start, lengthOf(source) - seconds(sourceSec), grid.length - start);
    const level = curve(levels.map(([step, levelDb]) => [grid.sec(step - fromStep), levelDb] as const), length).map((value) => db(value));
    mixInto(out, scale(slice(source, seconds(sourceSec), seconds(sourceSec) + length), level), start);
  };
  lay("ocean/1", at(0), at(20), 1.5, [[at(0), -60], [at(4), -9], [at(14), -12], [at(20), -60]]);
  lay("ocean/3", at(80), at(97), 0.8, [[at(80), -60], [at(83), -6], [at(92), -8], [at(97), -60]]);
  lay("ocean/2", at(94), at(110, 2), 0.3, [[at(94), -60], [at(98), -9], [at(108), -5], [at(110, 2), -60]]);
  lay("ocean/1", at(184), at(192, 20), 3, [[at(184), -60], [at(187), -9], [at(190), -13], [at(192, 20), -60]]);
  return eq(scale(out, waves(grid)), [{ kind: "lowCut", hz: 420, slope: 24 }, { kind: "bell", hz: 3000, db: -3, q: 0.7 }]);
};

export const playSwell = (grid: Grid, bars: readonly number[]): Stereo => {
  const out = stereo(grid.length);
  bars.forEach((bar, index) => {
    const source = highpass(asset(index % 2 === 0 ? "crash/1" : "crash/2"), 900, 24);
    const length = seconds(grid.sec(24));
    const back = scale(reverse(slice(source, 0, length)), curve([[0, 0], [grid.sec(16), 0.25, -1.5], [grid.sec(24), 1, -1.5]], length));
    mixInto(out, fade(back, 0, 0.004), grid.sample(at(bar)) - length, { gain: 0.5 });
  });
  return out;
};

export const playVoice = (grid: Grid, lines: ReadonlyArray<readonly [step: number, name: string, gainDb: number, throwDb: number]>): Stereo => {
  const out = stereo(grid.length);
  for (const [step, name, gainDb, throwDb] of lines) {
    const spoken = stereo(seconds(4));
    mixInto(spoken, voiceLine(name), 0);
    const thrown = echo(highpass(spoken, 500, 12), { sec: grid.sec(6), feedback: 0.42, pingPong: true, lowHz: 500, highHz: 3200 });
    mixInto(out, sum(seated(spoken, { roomDb: -10 }), scale(thrown, db(throwDb))), grid.sample(step), { gain: db(gainDb) });
  }
  return out;
};
