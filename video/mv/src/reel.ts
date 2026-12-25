import type { Cast } from "../stage/src/cast.ts";
import type { Pose } from "../stage/src/pose.ts";
import { smooth } from "../stage/src/track.ts";
import { SIZE } from "./frame.ts";
import { stamp } from "./ink.ts";
import type { Hit } from "./song.ts";

export type Frame = { sec: number; strong?: boolean; weight?: number };

export const sparse = (times: number[], most = 33) => {
  let last = -Infinity;
  return times.filter((sec) => {
    if (sec - last < 1 / most - 1e-4) return false;
    last = sec;
    return true;
  });
};

export const pulses = (from: number, to: number, rate: number) => Array.from({ length: Math.max(0, Math.ceil((to - from) * rate - 1e-6)) }, (_, index) => from + index / rate);

export const pitchOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export const shutterOf = (midi: number) => {
  let rate = pitchOf(midi) / 2;
  while (rate > 33) rate /= 2;
  return rate;
};

export const merged = (frames: Frame[], strong: Hit[] = []) => {
  const all = frames.map((frame) => ({ ...frame }));
  for (const hit of strong) {
    const near = all.find((one) => Math.abs(one.sec - hit.sec) < 0.018);
    if (near) near.strong = true;
    else all.push({ sec: hit.sec, strong: true });
  }
  return all.sort((a, b) => a.sec - b.sec);
};

export const reel = (
  cast: Cast,
  frames: Frame[],
  options: { pose: (sec: number) => Pose; spot: (sec: number) => [number, number]; end: number; bold?: number; thin?: number; subs?: number; size?: number; group?: number; flip?: number; trail?: number; stay?: number },
) => {
  const { pose, spot, end, bold = 2.9, thin = 1.75, subs = 4, size = SIZE, group = 0, flip = 1, trail = 0.9, stay = 0 } = options;
  frames.forEach((frame, index) => {
    const gap = (frames[index + 1]?.sec ?? end) - frame.sec;
    const quick = smooth(0.2, 0.06, gap);
    const { strong = false, weight = 1 } = frame;
    stamp(cast, {
      sec: frame.sec,
      force: 0.8,
      pose,
      spot,
      size,
      group,
      flip,
      subs: quick < 0.2 ? subs : 1,
      gap: Math.min(0.0165, gap / 5),
      bold: bold * weight * (strong ? 1.25 : 1),
      thin: strong ? thin * 1.42 * weight : (thin + (trail - thin) * quick) * weight,
      body: strong ? 0.8 : 0.8 - quick * 0.6,
      fade: 0.35 - quick * 0.27,
      hold: Math.max(0.02, Math.min(0.045, gap), stay * quick),
      rest: trail < 0.1 ? 0.28 * (1 - quick) : 0.28,
    });
  });
};
