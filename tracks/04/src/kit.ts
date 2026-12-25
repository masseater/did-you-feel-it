import { fileURLToPath } from "node:url";
import {
  clip,
  compress,
  cored,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  layer,
  lengthOf,
  lowpass,
  mixInto,
  normalize,
  peakOf,
  pitched,
  playBreak,
  reverb,
  sample,
  scale,
  slice,
  SR,
  stereo,
  strike,
  sum,
  toMono,
  transient,
  width,
  type Break,
  type Grid,
  type Hit,
  type HitOptions,
  type Stereo,
} from "../../../common/src/index.ts";

const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));

export const asset = (id: string): Stereo => sample(ASSETS + id + ".flac");

const shot = (name: string): Stereo => sample("packs/dnb-essentials/D_B Essentials/Drum Hits/" + name + ".wav");

const turns = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1);

const shaped = (source: Stereo, points: ReadonlyArray<readonly [ms: number, levelDb: number]>): Stereo => {
  const last = points.at(-1)?.[0] ?? 0;
  const length = Math.min(lengthOf(source), Math.round((last / 1000) * SR));
  const levels = curve(
    points.map(([ms, levelDb]) => [ms / 1000, levelDb] as const),
    length,
  ).map((value) => db(value));
  return fade(scale(slice(source, 0, length), levels), 0, 0.006);
};

const HOP = 24;

const steepest = (source: Stereo): number => {
  const mono = toMono(source);
  const cells = Math.min(160, Math.floor(mono.length / HOP) - 2);
  const levels = Array.from({ length: Math.max(3, cells) }, (_, cell) => {
    let power = 0;
    for (let index = cell * HOP; index < (cell + 2) * HOP; index += 1) power += (mono[index] ?? 0) ** 2;
    return Math.sqrt(power);
  });
  let best = 0;
  let rise = levels[0] ?? 0;
  for (let cell = 1; cell < levels.length; cell += 1) {
    const change = levels[cell]! - (levels[cell - 2] ?? 0);
    if (change > rise) {
      rise = change;
      best = cell;
    }
  }
  return Math.max(0, best - 1) * HOP;
};

const alignedTo = (source: Stereo, ms: number): Stereo => {
  const lead = Math.round((ms / 1000) * SR);
  const from = steepest(source) - lead;
  const out = stereo(lengthOf(source));
  mixInto(out, source, -from);
  return fade(out, Math.min(0.0025, ms / 1000), 0.01);
};

const roomed = (source: Stereo, options: { decaySec: number; wetDb: number; tailSec: number; lowCutHz: number; dampHz: number }): Stereo => {
  const length = lengthOf(source) + Math.round(options.tailSec * SR);
  const open = stereo(length);
  mixInto(open, source, 0);
  const wet = reverb(open, { decaySec: options.decaySec, size: 0.42, preDelayMs: 4, lowCutHz: options.lowCutHz, dampHz: options.dampHz, motion: 2 });
  return fade(sum(open, scale(wet, db(options.wetDb))), 0, 0.03);
};

type Tier = readonly [below: number, pool: readonly Stereo[]];

const strikeTiers = (grid: Grid, events: readonly Hit[], tiers: readonly Tier[], options: HitOptions): Stereo => {
  let floor = 0;
  const layers = tiers.map(([below, pool]) => {
    const inside = events.filter((hit) => hit.vel >= floor && hit.vel < below);
    floor = below;
    return strike(grid, inside, pool, options);
  });
  return sum(...layers);
};

const KICK_FLAT = -9.15;

const kickBody = (turn: number, semitones: number): Stereo => {
  const floor = shaped(lowpass(pitched(shot("Jungle Kick 07"), KICK_FLAT + semitones), 1800, 12), [[0, 0], [72, 0], [120, -8], [165, -26], [195, -50]]);
  const punch = shaped(highpass(pitched(shot("Jungle Kick 07"), -2.5), 84, 24), [[0, 0], [22, 0], [48, -12], [80, -44]]);
  const knock = shaped(highpass(lowpass(pitched(asset("kick/room-" + String(turn)), -2), 3200, 12), 130, 24), [[0, 0], [28, -1], [70, -12], [120, -44]]);
  const click = shaped(highpass(asset("snare/tight-" + String(turn)), 1800, 24), [[0, 0], [5, -3], [16, -18], [30, -44]]);
  const beater = shaped(eq(asset("stick/14"), [{ kind: "lowCut", hz: 700, slope: 12 }, { kind: "highCut", hz: 5200, slope: 12 }]), [[0, 0], [10, -4], [30, -40]]);
  const whole = layer(
    { audio: normalize(floor, -1) },
    { audio: normalize(punch, -1), gainDb: -7 },
    { audio: normalize(knock, -1), gainDb: -8 },
    { audio: normalize(click, -1), gainDb: -2 },
    { audio: normalize(beater, -1), gainDb: -4 },
  );
  const toned = eq(whole, [{ kind: "lowCut", hz: 30, slope: 24 }, { kind: "bell", hz: 260, db: -3, q: 0.9 }]);
  return normalize(drive(toned, { shape: "tanh", gainDb: 4, trimDb: -3 }), -1);
};

const crossing = (grid: Grid, events: readonly Hit[], crossedAt: number, body: (turn: number, semitones: number) => Stereo): Stereo => {
  const options = { velocityDb: 20, offsetMs: 0.5 };
  return sum(
    strike(grid, events.filter((hit) => hit.step < crossedAt), turns(4).map((turn) => body(turn, 0)), options),
    strike(grid, events.filter((hit) => hit.step >= crossedAt), turns(4).map((turn) => body(turn, 1)), options),
  );
};

export const playKick = (grid: Grid, events: readonly Hit[], crossedAt: number): Stereo => crossing(grid, events, crossedAt, kickBody);

const snareBody = (turn: number, semitones: number): Stereo => {
  const body = shaped(lowpass(pitched(shot("D_B Snare 01"), semitones), 1400, 12), [[0, 0], [70, 0], [150, -9], [230, -40]]);
  const main = shaped(pitched(asset("snare/main-" + String(32 + turn)), 2.25 + semitones), [[0, 0], [80, 0], [230, -8], [330, -40]]);
  const bright = shaped(highpass(pitched(shot("D_B Snare 04"), semitones), 1500, 12), [[0, 0], [45, -1], [82, -18]]);
  const crisp = shaped(highpass(pitched(shot("D_B Snare 17"), 0.4 + semitones), 900, 12), [[0, 0], [50, -2], [130, -26]]);
  const tail = shaped(highpass(pitched(shot("Jungle Snare 16"), semitones), 1800, 12), [[0, -30], [30, 0], [150, -4], [310, -40]]);
  const layers = layer(
    { audio: normalize(body, -1) },
    { audio: normalize(main, -1), gainDb: -3 },
    { audio: normalize(bright, -1), gainDb: -4 },
    { audio: normalize(crisp, -1), gainDb: -4 },
    { audio: normalize(tail, -1), gainDb: -10 },
  );
  const whole = cored(layers, { hz: 207 * 2 ** (semitones / 12), mixDb: -9, take: turn * 3 });
  const fat = compress(whole, { thresholdDb: -20, ratio: 3.5, attackMs: 6, releaseMs: 90, makeupDb: 6, mix: 0.7 });
  const toned = eq(fat, [
    { kind: "lowCut", hz: 130, slope: 24 },
    { kind: "bell", hz: 480, db: -2, q: 1 },
    { kind: "bell", hz: 1350, db: 2.5, q: 0.8 },
    { kind: "highShelf", hz: 5600, db: 6 },
  ]);
  const wet = roomed(toned, { decaySec: 0.42, wetDb: -9, tailSec: 0.16, lowCutHz: 300, dampHz: 9000 });
  return normalize(clip(drive(normalize(wet, -1), { shape: "soft", gainDb: 3, trimDb: -2 }), { ceilingDb: -3, softness: 0.5 }), -1);
};

export const playSnare = (grid: Grid, events: readonly Hit[], crossedAt: number): Stereo => crossing(grid, events, crossedAt, snareBody);

export const playRim = (grid: Grid, events: readonly Hit[]): Stereo =>
  strike(
    grid,
    events,
    turns(4).map((turn) =>
      normalize(roomed(eq(shaped(asset("snare/rim-" + String(8 + turn)), [[0, 0], [80, -2], [260, -36]]), [{ kind: "lowCut", hz: 260, slope: 12 }, { kind: "bell", hz: 480, db: -4, q: 2 }, { kind: "highShelf", hz: 6000, db: 4 }]), { decaySec: 0.5, wetDb: -8, tailSec: 0.2, lowCutHz: 400, dampHz: 9000 }), -1),
    ),
    { velocityDb: 20, offsetMs: 1 },
  );

export const playGhost = (grid: Grid, events: readonly Hit[]): Stereo => {
  const tuned = (levels: readonly number[]): Stereo[] => levels.map((level) => pitched(asset("ghost/" + String(level).padStart(2, "0")), 2.2));
  const dry = strikeTiers(
    grid,
    events,
    [
      [0.34, tuned([4, 8])],
      [0.5, tuned([12, 16])],
      [1.01, tuned([20, 24])],
    ],
    { velocityDb: 20, maxSec: 0.2, fadeSec: 0.06, offsetMs: 1 },
  );
  return eq(dry, [{ kind: "lowCut", hz: 170, slope: 12 }, { kind: "highShelf", hz: 5000, db: 2.5 }]);
};

const tipped = (source: Stereo, turn: number, tipDb: number): Stereo => {
  const tip = shaped(highpass(asset("snare/tight-" + String(turn)), 2600, 24), [[0, 0], [4, -4], [14, -20], [26, -46]]);
  return layer({ audio: normalize(source, -1) }, { audio: normalize(tip, -1), gainDb: tipDb });
};

export const playBrush = (grid: Grid, events: readonly Hit[]): Stereo => {
  const pool = (level: string): Stereo[] =>
    turns(4).map((turn) => {
      const swat = highpass(asset("brush/" + level + "-" + String(turn)), 180, 24);
      const peak = peakOf(swat);
      return scale(tipped(transient(alignedTo(swat, 1), { attackDb: 6, sustainDb: -2 }), turn, -3), peak);
    });
  const dry = strikeTiers(
    grid,
    events,
    [
      [0.38, pool("03")],
      [0.56, pool("06")],
      [0.72, pool("09")],
      [1.01, pool("12")],
    ],
    { velocityDb: 18, maxSec: 0.32, fadeSec: 0.1, offsetMs: 1 },
  );
  return eq(dry, [{ kind: "lowCut", hz: 180, slope: 24 }, { kind: "bell", hz: 440, db: -4, q: 1.2 }, { kind: "highShelf", hz: 4500, db: 7 }]);
};

export const playStick = (grid: Grid, events: readonly Hit[]): Stereo => {
  const cross = [12, 14, 16].map((level) => asset("stick/" + String(level)));
  const tight = turns(4).map((turn) => pitched(asset("snare/tight-" + String(turn)), 3));
  const dry = strikeTiers(
    grid,
    events,
    [
      [0.58, cross],
      [1.01, tight],
    ],
    { velocityDb: 20, maxSec: 0.16, fadeSec: 0.05, offsetMs: 1 },
  );
  return eq(dry, [{ kind: "lowCut", hz: 240, slope: 24 }, { kind: "bell", hz: 1600, db: -2, q: 0.8 }, { kind: "highShelf", hz: 6500, db: 4 }]);
};

export const playFill = (grid: Grid, events: readonly Hit[]): Stereo => {
  const pool = turns(4).map((turn) => {
    const swat = alignedTo(asset("brush/12-" + String(turn)), 3);
    const under = pitched(alignedTo(asset("brush/09-" + String(((turn + 1) % 4) + 1)), 3), -4);
    const body = pitched(asset("ghost/" + String(16 + 4 * (turn % 3)).padStart(2, "0")), -1.5);
    const whole = layer(
      { audio: normalize(shaped(swat, [[0, 0], [180, -4], [420, -40]]), -1) },
      { audio: normalize(shaped(under, [[0, 0], [140, -5], [320, -40]]), -1), gainDb: -4 },
      { audio: normalize(shaped(lowpass(body, 1800, 12), [[0, 0], [60, -3], [160, -40]]), -1), gainDb: -9, delayMs: 2 },
    );
    const toned = eq(whole, [{ kind: "lowCut", hz: 150, slope: 24 }, { kind: "bell", hz: 440, db: -3, q: 1 }, { kind: "highShelf", hz: 4000, db: 5 }]);
    return normalize(roomed(toned, { decaySec: 0.5, wetDb: -10, tailSec: 0.2, lowCutHz: 260, dampHz: 7600 }), -1);
  });
  return strike(grid, events, pool, { velocityDb: 20, offsetMs: 2 });
};

export const playHat = (grid: Grid, events: readonly Hit[]): Stereo => {
  const pool = (level: number): Stereo[] => turns(4).map((turn) => asset("hat/closed-" + String(level) + "-" + String(turn)));
  const dry = strikeTiers(
    grid,
    events,
    [
      [0.42, pool(2)],
      [0.72, pool(3)],
      [1.01, pool(4)],
    ],
    { velocityDb: 22, maxSec: 0.075, fadeSec: 0.055, choke: true, offsetMs: 1 },
  );
  return width(eq(dry, [{ kind: "lowCut", hz: 620, slope: 24 }, { kind: "highShelf", hz: 9500, db: 2 }]), 0.55);
};

export const playOpenHat = (grid: Grid, events: readonly Hit[]): Stereo =>
  width(eq(strike(grid, events, turns(3).map((turn) => asset("hat/open-2-" + String(turn))), { velocityDb: 18, maxSec: 0.21, fadeSec: 0.09, offsetMs: 1 }), [
    { kind: "lowCut", hz: 900, slope: 24 },
    { kind: "highShelf", hz: 8500, db: 2 },
  ]), 0.6);

export const playShaker = (grid: Grid, events: readonly Hit[]): Stereo => {
  const pool = (way: string): Stereo[] => turns(2).map((turn) => normalize(alignedTo(highpass(asset("shaker/" + way + "-" + String(turn)), 2600, 24), 5), -3));
  const strong = events.filter((hit) => Math.floor(hit.step + 0.01) % 2 === 0);
  const weak = events.filter((hit) => Math.floor(hit.step + 0.01) % 2 !== 0);
  return width(
    sum(
      strike(grid, strong, pool("down"), { velocityDb: 22, offsetMs: 4, pan: 0.18, maxSec: 0.085, fadeSec: 0.03 }),
      strike(grid, weak, pool("up"), { velocityDb: 22, offsetMs: 4, pan: -0.18, maxSec: 0.085, fadeSec: 0.03 }),
    ),
    0.6,
  );
};

export type Slice = Hit & { slice: number };

export const playLoop = (grid: Grid, row: Break, slices: readonly Slice[], semitones: number): Stereo => {
  const raw = playBreak(grid, row, slices, { semitones, gain: (hit) => 0.55 + 0.45 * hit.vel });
  const lean = eq(raw, [{ kind: "lowCut", hz: 380, slope: 24 }, { kind: "highShelf", hz: 5000, db: 3 }, { kind: "highCut", hz: 14500, slope: 12 }]);
  return width(transient(lean, { attackDb: 6, sustainDb: -9 }), 1.7);
};

export const playSideLoop = (grid: Grid, row: Break, slices: readonly Slice[], semitones: number): Stereo => {
  const raw = toMono(playBreak(grid, row, slices, { semitones, gain: (hit) => 0.4 + 0.6 * hit.vel }));
  const old = eq(raw, [{ kind: "lowCut", hz: 120, slope: 24 }, { kind: "bell", hz: 420, db: -2, q: 1 }, { kind: "highShelf", hz: 5000, db: 4 }]);
  const out = stereo(raw.length);
  const pressed = compress(old, { thresholdDb: -24, ratio: 3, attackMs: 1.5, releaseMs: 90, makeupDb: 7 });
  mixInto(out, clip(pressed, { ceilingDb: -3, softness: 0.5 }), 0, { pan: -0.88 });
  return out;
};

export const playRide = (grid: Grid, events: readonly Hit[]): Stereo => {
  const bow = (level: number): Stereo[] => turns(4).map((turn) => asset("ride/bow-" + String(level) + "-" + String(turn)));
  const bell = turns(3).map((turn) => asset("ride/bell-1-" + String(turn)));
  return width(eq(
    sum(
      strikeTiers(grid, events, [[0.55, bow(1)], [0.72, bow(2)], [1.01, bow(3)]], { velocityDb: 16, maxSec: 0.9, fadeSec: 0.4, offsetMs: 1 }),
      scale(strike(grid, events.filter((hit) => hit.vel >= 0.72), bell, { velocityDb: 16, maxSec: 0.7, fadeSec: 0.4, offsetMs: 1 }), db(-9)),
    ),
    [{ kind: "lowCut", hz: 700, slope: 24 }, { kind: "bell", hz: 4200, db: -2, q: 0.8 }],
  ), 0.7);
};

const CRASHES = ["CyCdh_K3Crash-02", "CyCdh_K3Crash-03"].map((name) => "packs/drums/musicradar-drum-samples/Drum Kits/Kit 3 - Acoustic/" + name + ".wav");

export const playCrash = (grid: Grid, events: readonly Hit[]): Stereo => {
  const swells = turns(2).map((turn) => asset("crash/" + String(turn)));
  const struck = strike(grid, events, CRASHES.map((path) => sample(path)), { velocityDb: 18, offsetMs: 1 });
  const bloom = strike(grid, events, swells, { velocityDb: 18, offsetMs: 1 });
  return eq(sum(struck, scale(bloom, db(-7))), [{ kind: "lowCut", hz: 520, slope: 24 }, { kind: "bell", hz: 3600, db: -3, q: 0.7 }, { kind: "highShelf", hz: 8000, db: 3 }]);
};

export const playSnap = (grid: Grid, events: readonly Hit[]): Stereo => {
  const snaps = [2, 4].map((turn) => alignedTo(highpass(asset("snap/" + String(turn)), 420, 24), 3));
  const claps = turns(4).map((turn) => alignedTo(highpass(asset("clap/" + String(turn)), 480, 24), 3));
  const both = sum(strike(grid, events, snaps, { velocityDb: 16, offsetMs: 2 }), scale(strike(grid, events, claps, { velocityDb: 16, offsetMs: 2 }), db(-2)));
  return width(both, 1.2);
};

export const playStir = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  events.forEach((hit, index) => {
    const source = asset("stir/" + String(2 + (index % 2)) + "-" + String((index % 2) + 1));
    const length = Math.round(grid.sec(8) * SR);
    const from = Math.round((0.4 + ((index * 0.37) % 4.2)) * SR);
    const swept = scale(slice(source, from, from + length), curve([[0, 0], [grid.sec(3.2), 1, -1.5], [grid.sec(8), 0, 1.5]], length));
    mixInto(out, swept, grid.sample(hit.step), { gain: db((hit.vel - 1) * 20), pan: index % 2 === 0 ? -0.45 : 0.45 });
  });
  return eq(out, [{ kind: "lowCut", hz: 900, slope: 24 }, { kind: "highShelf", hz: 6000, db: 3 }]);
};
