import { SR, toDb, type Stereo } from "./core.ts";

export type Tick = { sec: number; db: number };

const HALF = Math.round(0.02 * SR);
const APART_SEC = 0.012;

const distanceTo = (onsets: readonly number[], sec: number): number => {
  let low = 0;
  let high = onsets.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (onsets[middle]! < sec) low = middle + 1;
    else high = middle;
  }
  return Math.min(Math.abs((onsets[low] ?? Infinity) - sec), Math.abs((onsets[low - 1] ?? -Infinity) - sec));
};

export const ticksOf = (audio: Stereo, onsets: readonly number[], options: { ratio?: number; floorDb?: number } = {}): Tick[] => {
  const ratio = options.ratio ?? 14;
  const floor = 10 ** ((options.floorDb ?? -50) / 20);
  const ordered = onsets.toSorted((first, second) => first - second);
  const found: Tick[] = [];
  for (const channel of [audio.left, audio.right]) {
    let total = 0;
    for (let index = 0; index <= HALF; index += 1) total += channel[index]! ** 2;
    for (let index = 1; index + 1 < channel.length; index += 1) {
      total += (channel[index + HALF] ?? 0) ** 2 - (channel[index - HALF - 1] ?? 0) ** 2;
      const bend = Math.abs(channel[index + 1]! - 2 * channel[index]! + channel[index - 1]!);
      if (bend < floor || bend < ratio * Math.sqrt(Math.max(total, 1e-14) / (2 * HALF + 1))) continue;
      const sec = index / SR;
      if (distanceTo(ordered, sec) < APART_SEC) continue;
      const known = found.findLast((tick) => Math.abs(tick.sec - sec) < 0.01);
      if (known === undefined) found.push({ sec, db: toDb(bend) });
      else if (toDb(bend) > known.db) Object.assign(known, { sec, db: toDb(bend) });
    }
  }
  return found.toSorted((first, second) => first.sec - second.sec);
};
