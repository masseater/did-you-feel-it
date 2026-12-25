import {
  at,
  automate,
  byTime,
  chorus,
  compress,
  db,
  drive,
  duck,
  echo,
  eq,
  highpass,
  hush,
  lowpass,
  reverb,
  scale,
  sum,
  toStereo,
  transient,
  width,
  type Grid,
  type Hit,
  type Part,
  type RenderContext,
  type Song,
  type Stem,
  type Stereo,
} from "../../../common/src/index.ts";
import { BRIDGE, CHANT, DROP1, DROP2, DROP3, FILL_RESTS, HUSHED, LAST, PRE2, ROLL1, STOP, WEEK1 } from "./form.ts";
import { sungNotes } from "./melody.ts";
import { kickHits, snareHits } from "./parts/club.ts";
import { stomps } from "./parts/hand.ts";
import { streetHits } from "./parts/street.ts";
import { hisses, leadOpening, titleBars } from "./parts/voice.ts";
import { closed, dip, openingIn, parted, roomFor } from "./tools.ts";

type Lane = { gain: number; room?: number; insert?: (audio: Stereo) => Stereo; sends?: Record<string, number> };
type Space = { room?: number; process: (audio: Stereo) => Stereo };
type Strike = { step: number };
type Mix = Pick<Song, "stems" | "returns" | "master"> & { carried: (part: Part, context: RenderContext, kept: readonly Strike[]) => Stereo };

const GATHERED: Record<string, string> = {
  window: "household",
  kitchen: "household",
  "room-kit": "household",
  foley: "steps",
  upstairs: "steps",
  bass: "low",
  sub: "low",
  reese: "growl",
  engine: "growl",
  home: "home",
  wall: "home",
  pad: "synth",
  stabs: "synth",
  crowd: "people",
  choir: "people",
  chops: "people",
  calls: "people",
  ground: "earth",
  quakes: "earth",
  city: "city",
  room: "city",
  kettle: "city",
  fx: "city",
};
const STRUCK = ["street", "club", "break"];
const ROOM_DB = 3;
const CHEER = WEEK1 + 4;

const pump = byTime<Hit>(kickHits, snareHits);
const allKicks = byTime<Hit>(kickHits, streetHits.filter((hit) => hit.vel > 0.9));
const strikes = byTime<Hit>(kickHits, snareHits, streetHits.filter((hit) => hit.vel > 0.6), stomps);
const sung = sungNotes(["lead"]);
const HEADS = [...Array.from({ length: 7 }, (_, index) => STOP + index), ...Array.from({ length: 7 }, (_, index) => PRE2 + index)];

const once = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};

const headsOf = (grid: Grid, hits: readonly Strike[]): Float32Array => {
  const out = new Float32Array(grid.length);
  for (const { step } of hits) {
    const start = grid.sample(step);
    for (let index = Math.max(0, start - 240); index < Math.min(out.length, start + 1056); index += 1) {
      const place = index - start;
      out[index] = Math.max(out[index]!, place < 0 ? 1 + place / 240 : place < 576 ? 1 : 1 - (place - 576) / 480);
    }
  }
  return out;
};

const between = (dry: Stereo, wet: Stereo, share: Float32Array): Stereo => ({
  left: dry.left.map((value, index) => value * share[index]! + wet.left[index]! * (1 - share[index]!)),
  right: dry.right.map((value, index) => value * share[index]! + wet.right[index]! * (1 - share[index]!)),
});

const mixes = new Map<string, Mix>();

export const mixOf = (grid: Grid): Mix => {
  const key = String(grid.sample(0)) + "+" + String(grid.length);
  const known = mixes.get(key);
  if (known !== undefined) return known;

  const still = once(() => hush(grid, HUSHED));
  const far = once(() => hush(grid, HUSHED, { floorDb: -26 }));
  const heads = once(() => automate(grid, [[0, 1], ...HEADS.flatMap((bar): [number, number][] => [[at(bar) - 0.2, 1], [at(bar), db(-6)], [at(bar, 3), db(-6)], [at(bar, 6), 1]])]));
  const titles = once(() => automate(grid, [[0, 1], ...titleBars.flatMap((bar): [number, number][] => [[at(bar) - 0.5, 1], [at(bar), db(-4)], [at(bar + 1, 12), db(-4)], [at(bar + 1, 15), 1]])]));
  const arc = once(() =>
    automate(grid, [
      [at(0), 1],
      [at(DROP1) - 2, 1],
      [at(DROP1) - 1, db(-1.4)],
      [at(ROLL1 + 14), db(-1)],
      [at(ROLL1 + 14, 1), 1],
      [at(DROP2) - 2, 1],
      [at(DROP2) - 1, db(-0.8)],
      [at(BRIDGE), db(-0.8)],
      [at(BRIDGE, 1), 1],
      [at(DROP3) - 1, 1],
      [at(DROP3), db(0.4)],
      [at(CHANT), 1],
      [at(WEEK1) - 1, 1],
      [at(WEEK1), db(1)],
      [at(LAST), db(1)],
      [at(LAST, 1), 1],
    ]),
  );
  const under = (depthDb: number): Float32Array => dip(grid, sung, depthDb);

  const opening = once(() => openingIn(grid, leadOpening()));
  const attacks = once(() => headsOf(grid, strikes));
  const tails = once(() => {
    const low = automate(grid, [[0, 1], [at(CHEER, 3.4), 1], [at(CHEER, 3.9), db(-8)], [at(CHEER, 15.6), db(-8)], [at(CHEER, 15.9), 1]]);
    return low.map((value, index) => 1 + (value - 1) * (1 - attacks()[index]!));
  });
  const given = (audio: Stereo, depthDb = ROOM_DB): Stereo => (depthDb === 0 ? audio : roomFor(audio, opening(), depthDb));
  const givenAfterHit = (audio: Stereo, depthDb?: number): Stereo => between(audio, given(audio, depthDb), attacks());

  const lanes: Record<string, Lane> = {
    street: {
      gain: -5,
      room: 5,
      insert: (audio) => parted(compress(drive(audio, { shape: "tube", gainDb: 5, trimDb: -4 }), { thresholdDb: -16, ratio: 2.5, attackMs: 12, releaseMs: 110, mix: 0.7, makeupDb: 2 }), under(2.5), 2600),
      sends: { ambience: -17 },
    },
    club: {
      gain: -5.5,
      room: 6,
      insert: (audio) => scale(parted(compress(audio, { thresholdDb: -10, ratio: 2, attackMs: 15, releaseMs: 90, mix: 0.6, makeupDb: 1 }), tails(), 250, 0.7, "high"), still()),
      sends: { ambience: -20 },
    },
    break: {
      gain: -11,
      room: 5,
      insert: (audio) =>
        scale(
          parted(compress(drive(highpass(width(audio, 1.5), 95, 24), { shape: "tube", gainDb: 10, trimDb: -7 }), { thresholdDb: -20, ratio: 5, attackMs: 6, releaseMs: 70, makeupDb: 5 }), under(3.5), 2600),
          still(),
        ),
      sends: { ambience: -14 },
    },
    tops: {
      gain: -13.5,
      room: 4,
      insert: (audio) =>
        scale(
          scale(parted(parted(highpass(transient(audio, { attackDb: 1.5, sustainDb: -2 }), 420, 12), under(3), 3200), hisses(grid, 6), 7000, 0.5), duck(grid, kickHits, { depthDb: 2, releaseMs: 70 })),
          still(),
        ),
    },
    window: { gain: -12, insert: (audio) => scale(parted(audio, under(4), 2200), still()), sends: { ambience: -10, hall: -17 } },
    kitchen: { gain: -12, insert: (audio) => scale(parted(audio, under(3), 2600), still()), sends: { ambience: -14, hall: -20 } },
    upstairs: { gain: -6, sends: { ambience: -14 } },
    "room-kit": { gain: -7, sends: { ambience: -11 } },
    foley: { gain: -13, room: 6, insert: (audio) => scale(audio, still()), sends: { ambience: -16, hall: -22 } },
    hand: { gain: -8 },
    bass: {
      gain: -5,
      insert: (audio) => scale(audio, duck(grid, allKicks, { depthDb: 7, attackMs: 1, holdMs: 35, releaseMs: 90 })),
    },
    sub: {
      gain: -5.5,
      insert: (audio) => scale(scale(audio, duck(grid, kickHits, { depthDb: 7, attackMs: 1, holdMs: 35, releaseMs: 90 })), still()),
    },
    reese: {
      gain: -7.5,
      insert: (audio) =>
        scale(
          scale(parted(eq(audio, [{ kind: "bell", hz: 320, db: -2, q: 1 }]), under(4), 1600), duck(grid, pump, { depthDb: 5, attackMs: 1, holdMs: 25, releaseMs: 100 })),
          still(),
        ),
      sends: { ambience: -26 },
    },
    engine: {
      gain: -8,
      insert: (audio) => scale(scale(parted(audio, under(5)), duck(grid, pump, { depthDb: 6, attackMs: 1, holdMs: 25, releaseMs: 95 })), still()),
      sends: { ambience: -24 },
    },
    piano: {
      gain: -7.5,
      insert: (audio) =>
        scale(
          scale(
            eq(compress(audio, { thresholdDb: -22, ratio: 2.2, attackMs: 14, releaseMs: 160, makeupDb: 2 }), [
              { kind: "lowCut", hz: 95, slope: 12 },
              { kind: "bell", hz: 260, db: -2.5, q: 1 },
              { kind: "highShelf", hz: 6000, db: -1 },
            ]),
            duck(grid, pump, { depthDb: 2.5, releaseMs: 110 }),
          ),
          scale(scale(still(), under(2)), heads()),
        ),
      sends: { hall: -13 },
    },
    wall: { gain: -10, insert: (audio) => scale(scale(audio, still()), under(5)), sends: { ambience: -9, hall: -18 } },
    home: { gain: -9, insert: (audio) => scale(audio, under(1.5)), sends: { ambience: -15, hall: -20 } },
    pad: {
      gain: -18,
      room: 8,
      insert: (audio) => scale(scale(scale(width(parted(audio, under(7), 1700), 1.6), duck(grid, pump, { depthDb: 5, releaseMs: 130 })), still()), under(2)),
      sends: { hall: -14 },
    },
    stabs: {
      gain: -16,
      room: 5,
      insert: (audio) => scale(scale(parted(width(audio, 1.4), under(6)), duck(grid, pump, { depthDb: 4, releaseMs: 90 })), still()),
      sends: { hall: -15, dotted: -20 },
    },
    voice: { gain: -1.7, room: 0, sends: { plate: -12, dotted: -18 } },
    backing: { gain: -8.5, insert: (audio) => scale(scale(parted(chorus(audio, { mix: 0.25, depthMs: 2 }), under(5), 2700), far()), titles()), sends: { plate: -11, hall: -16 } },
    crowd: { gain: -9, insert: (audio) => scale(scale(width(audio, 1.6), still()), under(8)), sends: { ambience: -14, hall: -18 } },
    choir: { gain: -12.5, room: 5, insert: (audio) => scale(scale(scale(audio, duck(grid, pump, { depthDb: 2, releaseMs: 120 })), still()), under(3)), sends: { hall: -9 } },
    chops: { gain: -7.5, insert: (audio) => scale(scale(audio, duck(grid, pump, { depthDb: 3, releaseMs: 90 })), still()), sends: { plate: -10, dotted: -10 } },
    calls: { gain: -16, sends: { hall: -18 } },
    ground: { gain: -8, insert: (audio) => scale(parted(audio, under(8), 1900), under(5)) },
    quakes: { gain: -5 },
    city: { gain: -8, insert: (audio) => scale(scale(audio, still()), under(3)) },
    room: { gain: -1, insert: (audio) => scale(audio, still()) },
    kettle: { gain: -11, sends: { hall: -12 } },
    fx: { gain: -8, insert: (audio) => scale(audio, still()), sends: { hall: -16 } },
  };

  const spaces: Record<string, Space> = {
    ambience: { process: (audio) => scale(reverb(audio, { decaySec: 0.55, size: 0.45, preDelayMs: 3, dampHz: 6500, lowCutHz: 260 }), still()) },
    plate: { room: 6, process: (audio) => scale(reverb(highpass(audio, 260, 12), { decaySec: 1.27, size: 0.75, preDelayMs: 20, dampHz: 8200, lowCutHz: 320 }), far()) },
    hall: { process: (audio) => scale(reverb(audio, { decaySec: 2.6, size: 1.35, preDelayMs: 26, dampHz: 5200, lowCutHz: 300 }), still()) },
    dotted: { process: (audio) => scale(lowpass(echo(audio, { sec: 6 * grid.stepSec, feedback: 0.42, pingPong: true, lowHz: 420, highHz: 3400 }), 5200, 12), scale(scale(far(), under(12)), closed(grid, FILL_RESTS))) },
  };

  const alone = Object.entries(lanes)
    .filter(([name]) => GATHERED[name] === undefined)
    .map(([name, { gain, room, insert, sends }]): [string, Stem] => {
      const give = STRUCK.includes(name) ? givenAfterHit : given;
      return [name, { gain, insert: (audio) => give(insert?.(audio) ?? audio, room), ...(sends === undefined ? {} : { sends }) }];
    });

  const mix: Mix = {
    stems: { ...Object.fromEntries(alone), ...Object.fromEntries(Object.values(GATHERED).map((name) => [name, {}])) },
    returns: Object.fromEntries(Object.entries(spaces).map(([name, { room, process }]) => [name, { process: (audio) => given(process(audio), room) }])),
    master: { lufs: -10, glueDb: 1.5, eq: [{ kind: "highShelf", hz: 4500, db: 2 }], prepare: (audio) => scale(audio, arc()) },
    carried: (part, context, kept) => {
      const { gain, room, insert, sends = {} } = lanes[part.stem]!;
      const audio = toStereo(part.render(context));
      const made = scale(insert?.(audio) ?? audio, db(gain));
      const own = kept.length === 0 ? given(made, room) : between(made, given(made, room), headsOf(grid, kept));
      const wet = Object.entries(sends).map(([name, level]) => ({ depth: spaces[name]!.room ?? ROOM_DB, audio: spaces[name]!.process(scale(own, db(level))) }));
      const depths = [...new Set(wet.map(({ depth }) => depth))];
      return sum(own, ...depths.map((depth) => given(sum(...wet.filter((layer) => layer.depth === depth).map((layer) => layer.audio)), depth)));
    },
  };
  mixes.set(key, mix);
  return mix;
};

export const gathered = (parts: Record<string, Part>): Record<string, Part> => {
  const keptIn = (lane: string): Strike[] =>
    Object.values(parts)
      .filter(({ stem }) => stem === lane)
      .flatMap(({ events = [] }) => events.filter(({ tag }) => lane === "room-kit" || tag === "loosen"));
  return Object.fromEntries(
    Object.entries(parts).map(([name, part]) => {
      const stem = GATHERED[part.stem];
      return [name, stem === undefined ? part : { ...part, stem, render: (context) => mixOf(context.grid).carried(part, context, keptIn(part.stem)) }];
    }),
  );
};
