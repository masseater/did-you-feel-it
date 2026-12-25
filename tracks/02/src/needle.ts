import { at, byTime, db, fade, mixInto, needle, readWav, scale, seated, seconds, stereo, type Hit, type Stereo } from "../../../common/src/index.ts";
import { askStrokes } from "./music.ts";
import { ASSETS, BAR, grid, HOLES } from "./plan.ts";

const RECORD_RATE = 100;

const motion = (file: string, fromSec: number, toSec: number): Float32Array =>
  readWav(ASSETS + file).left.slice(Math.round(fromSec * RECORD_RATE), Math.round(toSec * RECORD_RATE));

const TRACE: Hit = { step: at(170), vel: 0.8, tag: "trace" };

export const written: Hit[] = byTime(
  HOLES.map((bar) => ({ step: at(bar, 1.6), vel: 0.9, tag: "hole", free: true })),
  askStrokes,
  [TRACE],
);

export const renderNeedle = (): Stereo => {
  const out = stereo(grid.length);
  const shock = motion("quake.wav", 0, 12);
  const eruption = motion("scream.wav", 872, 892);
  const fading = motion("scream.wav", 1040, 1198);
  for (const [index, hit] of written.entries()) {
    const isTrace = hit.tag === "trace";
    const path = isTrace ? fading : hit.step > at(BAR.drop2a) && hit.step < at(BAR.drop2a, 4) ? eruption : shock;
    const length = seconds(isTrace ? 5.4 : hit.tag === "ask" ? 0.42 : 0.2);
    const scratch = needle(path, length, { seed: "needle" + String(index), exponent: isTrace ? 0.7 : 0.45, floor: isTrace ? 0.05 : 0.2 });
    const power = Math.sqrt(scratch.reduce((total, value) => total + value * value, 0) / scratch.length);
    const even = hit.tag === "hole" ? scale(scratch, db(-24) / power) : scratch;
    mixInto(out, seated(fade(even, 0.001, isTrace ? 1.6 : 0.03)), grid.sample(hit.step), { gain: hit.vel });
  }
  return out;
};
