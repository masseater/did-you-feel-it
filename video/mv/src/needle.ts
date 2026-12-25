import type { Paper } from "../stage/src/paper.ts";
import { needleSize, type Layout } from "./frame.ts";
import type { Hit, Song } from "./song.ts";

export type Needle = Paper["needle"];

export const latest = (hits: Hit[], now: number): Hit | undefined => {
  let low = 0;
  let high = hits.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (hits[mid]!.sec <= now) low = mid + 1;
    else high = mid;
  }
  return hits[low - 1];
};

export const needleOf = (song: Song, whips: Hit[] = song.hits("snare"), wave = (sec: number) => song.wave(sec)) => (now: number, layout: Layout, zoom: number, options: { lift?: number; show?: number; angle?: number } = {}): Needle => {
  const { lift = 0, show = 1, angle = 0.13 } = options;
  const hit = latest(whips, now);
  const since = hit ? now - hit.sec : 1;
  const whip = hit && since < 0.5 ? hit.vel * Math.exp(-since * 15) * Math.sin(since * Math.PI * 2 * 15) : 0;
  const low = wave(now);
  return { angle: angle + whip * 0.006, scale: needleSize(layout, zoom), lift, show, flex: [low * 6 + whip * 26, low * 10 + whip * 34] };
};
