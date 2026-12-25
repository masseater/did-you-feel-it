import { at, type Hit } from "../../../common/src/score.ts";
import { BAR, grid, MELTS, pitch, THIRTY, type Melt } from "./plan.ts";
import { pulseTimes, SCREAM_TONE } from "./quake.ts";

export type Scream = {
  tag: string;
  from: number;
  to: number;
  rate: (amount: number) => number;
};

const glide = (fromHz: number, toHz: number, bend: number) => (amount: number): number => {
  const start = fromHz ** -bend;
  const end = toHz ** -bend;
  return (start + (end - start) * amount) ** (-1 / bend);
};

export const REAL = { endSec: 832.5, endHz: 21.85, speed: pitch(83) / 21.85, below: 32 } as const;

const SLOWEST = THIRTY / (64 / 3);
const HALF_BEAT = THIRTY / 16;

const recorded = (durationSec: number) => (amount: number): number => {
  const sec = REAL.endSec - (1 - amount) * durationSec * REAL.speed;
  const [firstSec, firstHz] = SCREAM_TONE[0]!;
  if (sec < firstSec) {
    const opening = amount / (1 - (REAL.endSec - firstSec) / REAL.speed / durationSec);
    return SLOWEST * ((firstHz * REAL.speed) / REAL.below / SLOWEST) ** opening;
  }
  const place = (sec - firstSec) * 2;
  const index = Math.max(0, Math.min(SCREAM_TONE.length - 2, Math.floor(place)));
  const [, before] = SCREAM_TONE[index]!;
  const [, after] = SCREAM_TONE[index + 1]!;
  const tone = before + (after - before) * Math.min(1, Math.max(0, place - index));
  return (tone * REAL.speed) / REAL.below;
};

export const SCREAMS: readonly Scream[] = [
  { tag: "scream-1", from: at(0), to: at(3, 12), rate: glide(SLOWEST, pitch(52), 0.3) },
  { tag: "scream-2", from: at(26), to: at(35), rate: glide(HALF_BEAT, pitch(59), 0.45) },
  { tag: "scream-3", from: at(50), to: at(51, 14), rate: glide(HALF_BEAT, pitch(57), 0.4) },
  { tag: "scream-4", from: at(65), to: at(66, 14), rate: glide(HALF_BEAT, pitch(54), 0.4) },
  { tag: "scream-5", from: at(BAR.build2), to: at(107), rate: recorded(grid.sec(at(15))) },
  { tag: "scream-6", from: at(122), to: at(123, 14), rate: glide(HALF_BEAT, pitch(55), 0.4) },
];

export const REWIND: Scream = { tag: "scream-7", from: at(146), to: at(147, 14), rate: glide(HALF_BEAT, pitch(47), 0.4) };

export const SINKING: readonly Scream[] = [
  { tag: "glide-1", from: at(160), to: at(163, 8), rate: glide(THIRTY * 2, HALF_BEAT, -0.35) },
  { tag: "glide-2", from: at(163, 8), to: at(166), rate: glide(THIRTY, 1 / (2 * grid.stepSec), -0.35) },
];

export const curveOf = (scream: Scream): Float32Array => {
  const start = grid.sample(scream.from);
  const length = grid.sample(scream.to) - start;
  return Float32Array.from({ length }, (_, index) => scream.rate(index / length));
};

export const pulsesOf = (scream: Scream): number[] => pulseTimes(curveOf(scream), grid.sec(scream.from));

export const meltPulses = (melt: Melt): Array<{ sec: number; rate: number }> => {
  const start = grid.sec(melt.from);
  const end = grid.sec(melt.to);
  const held = grid.sec(melt.hold) / (end - start);
  const first = pitch(melt.midi);
  const last = 1 / (melt.unit * grid.stepSec);
  const rate = (amount: number): number => {
    const moved = Math.max(0, (amount - held) / (1 - held));
    return first * (last / first) ** (moved ** 0.85);
  };
  const cells = 20000;
  const turned = new Float64Array(cells + 1);
  for (let cell = 0; cell < cells; cell += 1) turned[cell + 1] = turned[cell]! + (rate((cell + 0.5) / cells) * (end - start)) / cells;
  const count = Math.round(turned[cells]!);
  const out: Array<{ sec: number; rate: number }> = [];
  let cell = 0;
  for (let index = 0; index < count; index += 1) {
    const wanted = (index / count) * turned[cells]!;
    while (cell < cells && turned[cell + 1]! < wanted) cell += 1;
    const amount = (cell + (wanted - turned[cell]!) / (turned[cell + 1]! - turned[cell]!)) / cells;
    out.push({ sec: start + amount * (end - start), rate: rate(amount) });
  }
  return out;
};

const asHit = (sec: number, vel: number, tag: string): Hit => ({ step: grid.stepOf(sec), vel, tag, free: true });

export const strengthAt = (rate: number): number => Math.min(1, Math.max(0.12, (rate / 1.45) ** -0.33));

export const screamEvents: Hit[] = [...SCREAMS, REWIND, ...SINKING].flatMap((scream) =>
  pulsesOf(scream).map((sec, index) => {
    const amount = (grid.stepOf(sec) - scream.from) / (scream.to - scream.from);
    return asHit(sec, strengthAt(scream.rate(amount)) * (index % 2 === 0 ? 1 : 0.8), scream.tag);
  }),
);

export const meltEvents: Hit[] = MELTS.flatMap((melt) =>
  meltPulses(melt).map(({ sec, rate }, index) => asHit(sec, strengthAt(rate) * (index % 2 === 0 ? 1 : 0.85), melt.tag)),
);

export const screamCurves = (): Array<{ tag: string; points: Array<[sec: number, hz: number]> }> =>
  [...SCREAMS, REWIND, ...SINKING].map((scream) => ({
    tag: scream.tag,
    points: Array.from({ length: 97 }, (_, index): [number, number] => {
      const amount = index / 96;
      return [
        Number(grid.sec(scream.from + (scream.to - scream.from) * amount).toFixed(4)),
        Number(scream.rate(amount).toFixed(3)),
      ];
    }),
  }));
