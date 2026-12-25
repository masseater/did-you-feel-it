import {
  at,
  compress,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  layer as layered,
  loopTo,
  lowpass,
  mixInto,
  noise,
  normalize,
  pan,
  pitched,
  random,
  reverb,
  scale,
  SR,
  stereo,
  sum,
  svf,
  toMono,
  toStereo,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { CROSSING_BARS } from "./crossing.ts";
import { rideDb, type Move } from "./motion.ts";
import { led } from "./onset.ts";
import { APPROACH, asset, EIGHTH, passNamed, PASSES } from "./plan.ts";
import { ERUPTION_BAR, KM_PER_BAR, layer, passKm, played, recordSecAt, window } from "./pressure.ts";

const NAMES = ["A1", "B1", "A2", "B2", "A3", "B3", "A4"] as const;
export const passHits: Hit[] = PASSES.map((pass) => ({ step: at(pass.bar), vel: 1 - pass.index * 0.08, tag: NAMES[pass.index]! }));
export const eruptionHits: Hit[] = [{ step: at(ERUPTION_BAR), vel: 1, tag: "eruption" }];

const RECORD: readonly Move[] = [
  [0, -30],
  [at(APPROACH), -26],
  [at(23, 6), -12],
  [at(24), 0],
  [at(27), -1],
  [at(28), -9],
  [at(47), -12],
  [at(64), -9],
  [at(80), -7],
  [at(88), 12],
  [at(95), 12],
  [at(96), 9],
  [at(101), 3],
  [at(103, 6), -4],
  [at(104), -7],
  [at(112), -14],
  [at(EIGHTH) - 10, -12],
  [at(EIGHTH), -60],
];

export const renderRecord = (grid: Grid): Stereo => {
  const raw = layer(grid);
  const body = new Float32Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) body[index] = raw[index]! / 20;
  const rounded = drive(compress(toStereo(body), { thresholdDb: -34, ratio: 3.5, attackMs: 4, releaseMs: 140, makeupDb: 15 }), {
    shape: "tube",
    gainDb: 9,
    trimDb: -5,
    bias: 0.1,
  });
  const shaped = eq(rounded, [
    { kind: "lowCut", hz: 70, slope: 24 },
    { kind: "bell", hz: 260, db: 3, q: 0.8 },
    { kind: "bell", hz: 900, db: 4, q: 0.7 },
    { kind: "highCut", hz: 6500, slope: 12 },
  ]);
  const wide: Stereo = { left: shaped.left, right: shaped.right.slice() };
  const shift = Math.round(0.013 * SR);
  for (let index = wide.right.length - 1; index >= shift; index -= 1) wide.right[index] = shaped.right[index - shift]!;
  return scale(wide, rideDb(grid, RECORD));
};

export const renderThump = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const pass of PASSES) {
    const arrival = recordSecAt(ERUPTION_BAR + passKm(pass.index) / KM_PER_BAR);
    const wave = played(window(arrival - 900, 5400), 5400 / 0.2, 34);
    const thump = fade(normalize(lowpass(toStereo(wave), 190, 12)), 0.004, 0.05);
    mixInto(out, thump, grid.sample(at(pass.bar)), { gain: db(-3.2 * pass.index * 0.6) });
  }
  return out;
};

type Sweep = {
  crosses: boolean;
  from: number;
  peak: number;
  to: number;
  backward: boolean;
  gainDb: number;
  low: number;
  high: number;
  gust?: { step: number; rise: number; fall: number; liftDb: number; higher: number };
};
const GUST = { step: at(22, 3.06), rise: 0.57, fall: 0.34, liftDb: 12, higher: 1.2 };
const SWEEPS: readonly Sweep[] = [
  { crosses: false, from: at(17), peak: at(23, 6), to: at(23, 6.4), backward: false, gainDb: 0, low: 260, high: 5200, gust: GUST },
  ...PASSES.map((pass): Sweep => ({
    crosses: true,
    from: at(pass.bar) - (pass.index === 0 || pass.index === 4 ? 2 : 20),
    peak: at(pass.bar),
    to: at(pass.bar + CROSSING_BARS),
    backward: pass.backward,
    gainDb: 7 - pass.index,
    low: 420,
    high: 3600 * 0.88 ** pass.index,
  })),
  { crosses: false, from: at(98), peak: at(103, 6), to: at(103, 6.4), backward: false, gainDb: 0, low: 300, high: 6000 },
  { crosses: false, from: at(164), peak: at(167, 6), to: at(167, 6.4), backward: true, gainDb: -5, low: 300, high: 2600 },
];

const gusting = ({ rise, fall }: { rise: number; fall: number }, steps: number): number => Math.exp(-((steps / (steps < 0 ? rise : fall)) ** 2));

export const renderWind = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  SWEEPS.forEach((sweep, index) => {
    const start = grid.sample(sweep.from);
    const length = grid.sample(sweep.to) - start;
    if (start > grid.length || start + length < 0) return;
    const top = (grid.sample(sweep.peak) - start) / length;
    const source = random("05/wind/" + String(index));
    const hiss = noise(length, source, "pink");
    const center = new Float32Array(length);
    const level = new Float32Array(length);
    const place = new Float32Array(length);
    for (let sample = 0; sample < length; sample += 1) {
      const amount = sample / length;
      const near = amount < top ? amount / top : 1 - (amount - top) / Math.max(1e-6, 1 - top);
      const blowing = sweep.gust === undefined ? 0 : gusting(sweep.gust, (sample + start - grid.sample(sweep.gust.step)) / SR / grid.stepSec);
      center[sample] = sweep.low * (sweep.high / sweep.low) ** (near ** 1.6) * (sweep.gust?.higher ?? 1) ** blowing;
      level[sample] = near ** 2.2 * db((sweep.gust?.liftDb ?? 0) * blowing);
      const across = sweep.crosses ? (amount < top ? -0.9 : -0.9 + (1.8 * (amount - top)) / Math.max(1e-6, 1 - top)) : -0.95 + 1.9 * amount;
      place[sample] = sweep.backward ? -across : across;
    }
    const blown = svf(svf(hiss, "band", center, 1.1), "band", center, 0.9);
    const moved = pan(toStereo(scale(blown, level)), place);
    mixInto(out, moved, start, { gain: db(sweep.gainDb) * 1.6 });
  });
  return out;
};

export const renderBoom = (grid: Grid): Stereo => {
  const boom = led(asset("air/bd_boom.flac"), { searchMs: 30 });
  const roar = asset("air/misc_cineboom.flac");
  const gong = led(pitched(asset("chimes/gong_fff.flac"), -9), { searchMs: 60 });
  const swell = Math.round(1.05 * SR);
  const mixed = layered({ audio: boom, gainDb: 0 }, { audio: highpass(gong, 90, 12), gainDb: -9 });
  const long = Math.round(grid.sec(16 * 5) * SR);
  const tail = fade({ left: mixed.left.slice(0, long), right: mixed.right.slice(0, long) }, 0, grid.sec(16 * 2));
  const out = stereo(grid.length);
  const start = grid.sample(at(ERUPTION_BAR));
  mixInto(out, tail, start - Math.round(0.005 * SR), { gain: 1.7 });
  mixInto(out, fade(highpass(roar, 45, 12), 0.2, 1), start - swell, { gain: 1.3 });
  return out;
};

const TREES = ["tree_asc1", "tree_desc1"] as const;
export const treeHits: Hit[] = PASSES.filter((pass) => pass.index !== 0 && pass.index !== 4).map((pass) => ({ step: at(pass.bar), vel: 0.8, tag: NAMES[pass.index]! }));

export const renderTree = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const pass of PASSES) {
    const tree = normalize(highpass(asset("chimes/" + TREES[pass.backward ? 1 : 0] + ".flac"), 900, 24));
    const quick = pitched(tree, pass.backward ? 3 : 4);
    const length = quick.left.length;
    const across = curve([[0, pass.backward ? 0.9 : -0.9], [1.9, pass.backward ? -0.9 : 0.9], [length / SR, pass.backward ? -0.9 : 0.9]], length);
    mixInto(out, pan(toStereo(toMono(quick)), across), grid.sample(at(pass.bar)) - Math.round(0.25 * SR), { gain: db(-1.5 * pass.index) });
  }
  return out;
};

const DOORS: ReadonlyArray<readonly [step: number, pitch: number, side: number, gain: number]> = [
  [at(6, 8), -4, 0.6, 0.35],
  [at(19, 8), -5, -0.6, 0.45],
  [at(89, 8), -5, 0.65, 0.8],
  [at(91, 12), -7, -0.6, 0.7],
  [at(93, 8), -3, 0.3, 0.6],
];
export const doorHits: Hit[] = DOORS.map(([step, , , gain]) => ({ step, vel: gain, tag: "door" }));

export const renderDoors = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const door = led(asset("air/perc_door.flac"), { searchMs: 40 });
  for (const [step, pitch, side, gain] of DOORS) {
    mixInto(out, highpass(pitched(door, pitch), 110, 12), grid.sample(step) - Math.round(0.005 * SR), { gain, pan: side });
  }
  return sum(out, scale(reverb(out, { decaySec: 2.6, size: 1.1, preDelayMs: 25, dampHz: 3600, lowCutHz: 220 }), db(-4)));
};

const NIGHT: readonly Move[] = [
  [0, -60],
  [3, 8],
  [at(3), 9],
  [at(5), 2],
  [at(16) - 0.1, -2],
  [at(16) + 0.1, -40],
  [at(17), -14],
  [at(21), -8],
  [at(23, 6), -14],
  [at(24), -60],
  [at(87), -60],
  [at(89), -8],
  [at(95), -9],
  [at(99), -50],
  [at(158), -60],
  [at(163), -12],
  [at(167, 5.5), -8],
  [at(167, 6), -60],
  [at(EIGHTH), -60],
];

export const renderNight = (grid: Grid): Stereo => {
  const start = grid.sample(0);
  const full = grid.sample(at(EIGHTH)) - start;
  const spread = (name: string, gainDb: number, lowCut: number): Stereo => {
    const looped = loopTo(asset("air/" + name + ".flac"), full);
    const out = stereo(grid.length);
    mixInto(out, looped, start);
    return scale(highpass(out, lowCut, 12), db(gainDb));
  };
  const bugs = spread("crickets", 10, 1800);
  const gusts = spread("wind", -4, 120);
  const sea = spread("waves", -9, 200);
  const bells = spread("wind-chimes", -21, 1200);
  return scale(sum(bugs, gusts, sea, bells), rideDb(grid, NIGHT));
};
