import {
  ask,
  at,
  byTime,
  db,
  fade,
  gained,
  highpass,
  knockAt,
  knocks,
  loosen,
  lowpass,
  midi,
  mixInto,
  needle,
  random,
  readAudio,
  seated,
  seconds,
  slice,
  stereo,
  strike,
  strokes,
  sum,
  vault,
  type Hit,
  type Note,
  type Part,
  type Stereo,
} from "../../../../common/src/index.ts";
import { ARRIVAL, ASK_BAR, BRIDGE, DROPS, FRIDAYS, HEAVY, HUSHED, MONDAY, ROLL1, STOP, TRACK } from "../form.ts";
import { ASSETS, inTurn, onsetMs } from "../tools.ts";
import { feet } from "./feet.ts";

const DOOR_BAR = 33;
export const ASK_BARS = [ROLL1 + 14, BRIDGE + 15, ASK_BAR] as const;
const asks = ASK_BARS.map((bar) => ask(at(bar), midi("Bb4"), { vel: bar === ASK_BAR ? 0.7 : 0.78, hold: 5 }));
export const askNotes: Note[] = asks.flatMap(({ notes }) => notes);

const knock = DROPS.map((bar) => knockAt(TRACK, bar));
const door: Hit[] = [
  { step: at(DOOR_BAR), vel: 0.86, tag: "door" },
  { step: at(MONDAY), vel: 1, tag: "door" },
];

const strolls = byTime(
  FRIDAYS.flatMap((bar) => loosen(bar, { vel: bar === DOOR_BAR ? 1 : 0.85, softer: 0.94 })),
  loosen(STOP, { vel: 0.8, softer: 0.94 }),
);
export const stomps = HEAVY.flatMap((bar) => loosen(bar, { softer: 0.95 }));
const arrival = loosen(MONDAY, { softer: 0.95 });

const holes: Hit[] = HUSHED.map((bar) => ({ step: at(bar, 1.7), vel: 0.9, tag: "hole", free: true }));
const writing: Hit[] = byTime(
  holes,
  asks.map(({ stroke }) => stroke),
);

const theKnock = (): Stereo => knocks({ from: 0.9 }).at(-1)!;

const groundLeft = (fromBar: number, bars: number, barSec: number): Float32Array => {
  const audio = readAudio(ASSETS + "ground/ground.flac");
  return slice(audio, seconds(fromBar * barSec), seconds((fromBar + bars) * barSec)).left;
};

const tremble = (gaps: readonly number[], length: number): Float32Array => {
  const out = new Float32Array(length);
  for (const start of gaps) {
    for (let index = start; index < length; index += 1) {
      const turns = ((index - start) / 48000) * 5.8;
      if (turns > 6) break;
      out[index]! += 2 ** -turns * Math.sin(2 * Math.PI * turns);
    }
  }
  return out;
};

export const hand: Record<string, Part> = {
  knock: {
    stem: "hand",
    kind: "drum",
    midiKey: 77,
    events: knock,
    render: ({ grid }) => {
      const dry = gained(strike(grid, knock, theKnock()), 7.5);
      return sum(dry, gained(vault(dry), -14));
    },
  },
  door: {
    stem: "hand",
    kind: "drum",
    midiKey: 77,
    events: door,
    render: ({ grid }) => {
      const dry = strike(grid, door, theKnock());
      return sum(dry, gained(vault(dry), -10));
    },
  },
  strides: {
    stem: "foley",
    kind: "drum",
    midiKey: 76,
    events: strolls,
    render: ({ grid }) => {
      const dry = inTurn(grid, strolls, feet("stairs"), "strides", { velocityDb: 12, pan: (_, index) => (index % 2 === 0 ? -0.32 : 0.1) });
      return gained(sum(dry, gained(vault(dry), -10)), 6);
    },
  },
  stomps: {
    stem: "club",
    kind: "drum",
    midiKey: 47,
    events: stomps,
    render: ({ grid }) => inTurn(grid, stomps, feet("heavy"), "stomps", { velocityDb: 12, pan: (_, index) => (index % 2 === 0 ? -0.25 : 0.25) }),
  },
  arrival: {
    stem: "foley",
    kind: "drum",
    midiKey: 76,
    events: arrival,
    render: ({ grid }) => {
      const out = stereo(grid.length);
      const pool = feet("stairs");
      const source = random("arrival");
      arrival.forEach((hit, index) => {
        const near = index / 5;
        const one = pool[source.int(0, pool.length - 1)]!;
        const far = lowpass(one, 1800 + near * 9000, 12);
        const wet = vault(far);
        const start = grid.sample(hit.step) - Math.round(onsetMs(far) * 48);
        mixInto(out, far, start, { gain: hit.vel * db(-7 + near * 7), pan: -0.55 + near * 0.55 });
        mixInto(out, wet, start, { gain: hit.vel * db(-7 - near * 6), pan: -0.4 + near * 0.4 });
      });
      return out;
    },
  },
  needle: {
    stem: "hand",
    kind: "fx",
    events: writing,
    render: ({ grid }) => {
      const out = stereo(grid.length);
      const short = strokes({ from: 0.35, to: 0.65 });
      writing.forEach((hit, index) => {
        const seat = seated(short[index % short.length]!);
        const cut = hit.tag === "hole" ? fade(slice(seat, 0, seconds(2.2 * grid.stepSec)), 0.001, 0.03) : seat;
        mixInto(out, cut, grid.sample(hit.step), { gain: hit.vel * (hit.tag === "hole" ? 0.3 : 0.42) });
      });
      const quieting = needle(groundLeft(STOP - 2, 10, grid.barSec), seconds(9.85 * grid.barSec), { seed: "quieting", exponent: 0.9, floor: 0.01 });
      mixInto(out, seated(fade(quieting, 0.2, 0.05)), grid.sample(at(STOP - 2)), { gain: 0.11 });
      const starts = arrival.map((hit) => grid.sample(hit.step - at(ARRIVAL)));
      const climbing = needle(tremble(starts, seconds(grid.barSec)), seconds(grid.barSec), { seed: "climb", exponent: 0.8, floor: 0 });
      mixInto(out, seated(highpass(climbing, 700, 12)), grid.sample(at(ARRIVAL)), { gain: 0.1 });
      const last = needle(tremble([0], seconds(1.1)), seconds(1.1), { seed: "monday", exponent: 0.9, floor: 0 });
      mixInto(out, seated(last), grid.sample(at(MONDAY)) + seconds(0.05), { gain: 0.12 });
      return out;
    },
  },
};
