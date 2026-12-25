import type { Cast } from "../stage/src/cast.ts";
import type { Stage } from "../stage/src/stage.ts";
import type { Moves } from "../stage/src/pose.ts";
import { project, type View } from "../stage/src/view.ts";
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

export const seen = (cast: Cast, now: number, view: View, layout: Layout, options: { from?: number; to?: number; since?: number; tall?: number; turns?: number; wide?: number } = {}): number[] => {
  const { from = 0, to = cast.count, since = -1e9, tall = SIZE * 1.9, turns = Infinity, wide = Infinity } = options;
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
    if (view.drum > 0 && wide < Infinity) {
      const [x] = project(view, cast.xs[index]!, cast.ys[index]!);
      const edge = SIZE * wide * 1.3 * view.zoom;
      if (x < -edge || x > layout.w + edge) continue;
    }
    which.push(index);
  }
  return which;
};

export const thickness = (zoom: number) => (zoom >= 1 ? 1 : zoom ** -0.64);

const FRESH = [5.6, 4.4, 3.4];

export const heft = (cast: Cast, which: ArrayLike<number>, now: number, zoom: number, options: { base?: number; ghost?: number; fresh?: number[]; most?: number } = {}): Float32Array => {
  const { base = 2.2, ghost = 1, fresh = FRESH, most = Infinity } = options;
  const usual = base * thickness(zoom) * zoom;
  const far = zoom < 0.8 ? 1.15 : 1;
  const steps = [...fresh.map((px) => Math.max(1, Math.min(px * far, most * SIZE * 1.75 * zoom) / usual)), 1];
  const newest = new Map<number, { count: number; since: number }>();
  return Float32Array.from(which, (index) => {
    const group = cast.groups[index]!;
    const strike = cast.strikes[index]!;
    const run = cast.run(group);
    let last = newest.get(group);
    if (!last) {
      const count = upper(run, now);
      last = { count, since: now - (run[count - 1] ?? now) };
      newest.set(group, last);
    }
    if (cast.births[index]! > strike + 1e-6) return ghost;
    const rank = Math.max(0, last.count - upper(run, strike));
    const here = steps[Math.min(rank, steps.length - 1)]!;
    if (rank === 0) return here;
    const before = steps[Math.min(rank - 1, steps.length - 1)]!;
    return here + (before - here) * Math.exp(-last.since / 0.05);
  });
};

const upper = (sorted: number[], value: number) => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid]! <= value + 1e-6) low = mid + 1;
    else high = mid;
  }
  return low;
};

export const ridge = (zoom: number, units: number, px = 4.8, fade = 1.1) => {
  const usual = units * thickness(zoom);
  const width = Math.max(usual, px / zoom);
  return { width, thin: usual / width, fade };
};

export const voice = (zoom: number) => ridge(zoom, 3.2, 6.4, 5);

export const needleSize = (layout: Layout, zoom: number) => layout.unit * (zoom > 1 ? zoom ** 0.9 : zoom ** 0.42);
export const gainOf = (zoom: number) => (zoom >= 1.4 ? 0.66 : 0.66 - 0.24 * Math.min(1, (1.4 - zoom) / 0.9));

export const rate = (from: number, to: number, value: number) => Math.max(0, Math.min(1, (value - from) / (to - from)));
