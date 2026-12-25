import { at, lowpass, type Grid, type Stereo } from "../../../common/src/index.ts";
import { ride, type Move } from "./motion.ts";
import { PASSES } from "./plan.ts";

const REACH = 0.68;
export const CROSSING_BARS = 4;

export const crossing = (grid: Grid): Float32Array =>
  ride(
    grid,
    PASSES.flatMap((pass): Move[] => {
      const from = pass.backward ? REACH : -REACH;
      return [
        [at(pass.bar) - 10, 0],
        [at(pass.bar) - 1, from],
        [at(pass.bar, 4), from],
        [at(pass.bar + CROSSING_BARS) - 4, -from],
        [at(pass.bar + CROSSING_BARS), -from],
        [at(pass.bar + CROSSING_BARS + 3), 0],
      ];
    }),
  );

export const crossed = (audio: Stereo, grid: Grid, options: { aboveHz?: number; share?: number } = {}): Stereo => {
  const place = crossing(grid);
  const still = options.aboveHz === undefined ? undefined : lowpass(audio, options.aboveHz, 12);
  const share = options.share ?? 1;
  const length = audio.left.length;
  const out: Stereo = { left: new Float32Array(length), right: new Float32Array(length) };
  for (let index = 0; index < length; index += 1) {
    const angle = (((place[index] ?? 0) * share + 1) * Math.PI) / 4;
    const lowLeft = still?.left[index] ?? 0;
    const lowRight = still?.right[index] ?? 0;
    out.left[index] = lowLeft + (audio.left[index]! - lowLeft) * Math.SQRT2 * Math.cos(angle);
    out.right[index] = lowRight + (audio.right[index]! - lowRight) * Math.SQRT2 * Math.sin(angle);
  }
  return out;
};
