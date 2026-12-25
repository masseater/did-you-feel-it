import {
  at,
  compress,
  db,
  drive,
  echo,
  eq,
  fade,
  gained,
  mixInto,
  pitched,
  reverse,
  seconds,
  slice,
  stereo,
  sum,
  voiceLine,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { memo } from "./assets.ts";
import { BARS } from "./plan.ts";

const LINE = "was-it-difficult-to-stand-and-or-walk";
type Word = { from: number; to: number; vowelAt?: number; gainDb?: number };

const WORDS: Record<string, Word> = {
  whole: { from: 0, to: 2.66 },
  asked: { from: 0, to: 2.15, gainDb: 4 },
  finished: { from: 1.53, to: 2.66, gainDb: 2 },
  difficult: { from: 0.33, to: 0.79, vowelAt: 0.35, gainDb: 4 },
  stand: { from: 0.83, to: 1.4, vowelAt: 0.96, gainDb: 4 },
};

export const lines: Hit[] = [
  { step: at(29, 4), vel: 1, tag: "whole" },
  { step: at(71, 12), vel: 1, tag: "difficult" },
  { step: at(115, 7), vel: 1, tag: "asked" },
  { step: at(127, 12), vel: 1, tag: "difficult" },
  { step: at(143, 12), vel: 1, tag: "stand" },
  { step: at(159, 12), vel: 1, tag: "difficult" },
  { step: at(166, 4), vel: 1, tag: "finished" },
].filter((line) => line.step < at(BARS));

const word = memo((): Record<string, Stereo> => {
  const line = voiceLine(LINE);
  const made: Record<string, Stereo> = {};
  for (const [name, { from, to }] of Object.entries(WORDS)) made[name] = fade(slice(line, seconds(from), seconds(to)), 0.003, name === "asked" ? 0.004 : 0.03);
  return made;
});

const torn = (audio: Stereo): Stereo => {
  const low = pitched(audio, -2);
  const clear = eq(low, [{ kind: "lowCut", hz: 260, slope: 24 }]);
  const lit = eq(clear, [
    { kind: "bell", hz: 625, db: 4, q: 2 },
    { kind: "bell", hz: 1840, db: 5, q: 2 },
  ]);
  const broken = compress(drive(lit, { shape: "tanh", gainDb: 14 }), { thresholdDb: -18, ratio: 4, attackMs: 1, releaseMs: 60 });
  return eq(sum(broken, clear), [{ kind: "highShelf", hz: 2200, db: 8 }]);
};

const repeated = (audio: Stereo, sec: number): Stereo => {
  const long = stereo(audio.left.length + seconds(1.4));
  mixInto(long, audio, 0);
  return sum(long, gained(echo(long, { sec, feedback: 0.4, pingPong: true }), -12));
};

export const speech = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const said = word();
  for (const line of lines) {
    const tag = line.tag ?? "whole";
    const audio = said[tag]!;
    const { from, vowelAt, gainDb } = WORDS[tag]!;
    const shouted = vowelAt === undefined ? audio : repeated(torn(audio), grid.stepSec * 3);
    mixInto(out, shouted, grid.sample(line.step) - seconds((vowelAt ?? from) - from), { gain: db(gainDb ?? 0) });
  }
  const breath = fade(reverse(said["whole"]!), 1.4, 0.02);
  mixInto(out, breath, grid.sample(at(29, 4)) - breath.left.length, { gain: db(-15) });
  return out;
};
