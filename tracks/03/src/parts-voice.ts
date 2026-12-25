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
const WORDS: Record<string, readonly [from: number, to: number]> = {
  whole: [0, 2.66],
  asked: [0, 2.15],
  difficult: [0.35, 0.79],
  stand: [0.94, 1.45],
  andor: [1.53, 2.15],
  finished: [1.53, 2.66],
};

export const lines: Hit[] = [
  { step: at(29, 4), vel: 1, tag: "whole" },
  { step: at(71, 12), vel: 0.85, tag: "difficult" },
  { step: at(115, 7), vel: 1, tag: "asked" },
  { step: at(127, 12), vel: 0.9, tag: "difficult" },
  { step: at(143, 12), vel: 0.9, tag: "stand" },
  { step: at(159, 12), vel: 0.85, tag: "difficult" },
  { step: at(166, 4), vel: 1, tag: "finished" },
].filter((line) => line.step < at(BARS));

const word = memo((): Record<string, Stereo> => {
  const line = voiceLine(LINE);
  const made: Record<string, Stereo> = {};
  for (const [name, [from, to]] of Object.entries(WORDS)) made[name] = fade(slice(line, seconds(from), seconds(to)), 0.003, name === "asked" ? 0.004 : 0.03);
  return made;
});

const torn = (audio: Stereo): Stereo =>
  compress(
    drive(eq(pitched(audio, -2), [{ kind: "lowCut", hz: 260, slope: 24 }, { kind: "bell", hz: 625, db: 4, q: 2 }, { kind: "bell", hz: 1840, db: 5, q: 2 }]), {
      shape: "tanh",
      gainDb: 14,
    }),
    { thresholdDb: -18, ratio: 4, attackMs: 1, releaseMs: 60 },
  );

const repeated = (audio: Stereo, sec: number): Stereo => {
  const long = stereo(audio.left.length + seconds(1.4));
  mixInto(long, audio, 0);
  return sum(long, gained(echo(long, { sec, feedback: 0.4, pingPong: true }), -8));
};

export const speech = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const said = word();
  for (const line of lines) {
    const tag = line.tag ?? "whole";
    const audio = said[tag]!;
    const calm = tag === "whole" || tag === "asked" || tag === "finished";
    mixInto(out, calm ? audio : repeated(torn(audio), grid.stepSec * 3), grid.sample(line.step), { gain: db((line.vel - 1) * 12) });
  }
  const breath = fade(reverse(said["whole"]!), 1.4, 0.02);
  mixInto(out, breath, grid.sample(at(29, 4)) - breath.left.length, { gain: db(-15) });
  return out;
};
