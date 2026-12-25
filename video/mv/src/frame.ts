import type { Cast } from "../stage/src/cast.ts";
import type { Stage } from "../stage/src/stage.ts";
import type { Moves } from "../stage/src/pose.ts";
import type { View } from "../stage/src/view.ts";
import type { Song } from "./song.ts";

export type Layout = { w: number; h: number; tall: boolean; unit: number; tip: [number, number] };

export const layoutOf = (w: number, h: number): Layout => {
  const tall = h > w * 1.02;
  return { w, h, tall, unit: tall ? w / 1080 : Math.min(w / 1920, h / 1080), tip: tall ? [w * 0.72, h * 0.3] : [w * 0.705, h * 0.235] };
};

export type Kit = { song: Song; moves: Moves; stage: Stage };
export type Scene = { from: number; to: number; draw: (now: number, layout: Layout) => void; warm?: (layout: Layout) => void };

export const SIZE = 330;
export const LIGHT: [number, number, number] = [-0.6, 0.4, 0.5];
export const LAMP: [number, number, number, number] = [0.16, 0.44, 0.9, 0.012];

export const drumView = (layout: Layout, at: [number, number], options: { zoom: number; radius: number; turn: number; lean?: number; reach?: number }): View => ({
  tip: layout.tip,
  at,
  zoom: options.zoom * layout.unit,
  drum: options.radius,
  turn: options.turn,
  lean: options.lean ?? 0.1,
  reach: options.radius * (options.reach ?? 5),
});

export const seen = (cast: Cast, now: number, view: View, layout: Layout, options: { from?: number; to?: number; since?: number; tall?: number; turns?: number } = {}): number[] => {
  const { from = 0, to = cast.count, since = -1e9, tall = SIZE * 1.9, turns = Infinity } = options;
  const which: number[] = [];
  const side = (layout.w / view.zoom) * 1.2;
  const up = (layout.h - view.tip[1]) / view.zoom;
  const down = view.tip[1] / view.zoom;
  for (let index = from; index < to; index++) {
    const birth = cast.births[index]!;
    if (birth > now || birth < since) continue;
    const dx = cast.xs[index]! - view.at[0];
    if (view.drum > 0) {
      if (Math.abs(dx) > view.drum * Math.PI * 2 * turns) continue;
      if (Math.cos(dx / view.drum + view.turn) < -0.15) continue;
    } else if (Math.abs(dx) > side) continue;
    const dy = cast.ys[index]! - view.at[1];
    if (dy > up + view.drum * 0.5 || dy + tall < -down - view.drum * 0.5) continue;
    which.push(index);
  }
  return which;
};

export const thickness = (zoom: number) => (zoom >= 1 ? 1 : zoom ** -0.64);

export const needleSize = (layout: Layout, zoom: number) => layout.unit * (zoom > 1 ? zoom ** 0.9 : zoom ** 0.42);
export const gainOf = (zoom: number) => (zoom >= 1.4 ? 0.66 : 0.66 - 0.24 * Math.min(1, (1.4 - zoom) / 0.9));

export const rate = (from: number, to: number, value: number) => Math.max(0, Math.min(1, (value - from) / (to - from)));
