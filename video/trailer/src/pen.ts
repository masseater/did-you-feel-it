import { write } from "../../mv/stage/src/hand.ts";
import type { Trace } from "../../mv/stage/src/trace.ts";

type Dot = [number, number];
type Stroke = { points: Dot[]; u: number; long: number };
export type Word = { strokes: Stroke[]; end: number };
export type Step = { sec: number; x: number; y: number; up: boolean };
export type Nib = { x: number; y: number; up: number };

const HOP = 0.12;

const KANA: Record<string, { wide: number; strokes: Dot[][] }> = {
  き: {
    wide: 1.62,
    strokes: [
      [[0.24, 1.4], [0.82, 1.47], [1.34, 1.6]],
      [[0.16, 0.98], [0.82, 1.05], [1.44, 1.19]],
      [[0.66, 1.9], [0.92, 1.26], [1.27, 0.68]],
      [[0.42, 0.6], [0.36, 0.28], [0.68, 0.04], [1.24, 0.08]],
    ],
  },
  み: {
    wide: 1.72,
    strokes: [
      [[0.3, 1.62], [0.66, 1.7], [0.98, 1.72], [0.8, 1.12], [0.52, 0.46], [0.24, 0.24], [0.14, 0.5], [0.4, 0.74], [0.92, 0.66], [1.6, 0.44]],
      [[1.32, 1.12], [1.24, 0.56], [0.94, 0.02]],
    ],
  },
  が: {
    wide: 1.86,
    strokes: [
      [[0.12, 1.2], [0.6, 1.34], [0.98, 1.34], [1.04, 0.9], [0.9, 0.2], [0.76, 0.04], [0.56, 0.24]],
      [[0.66, 1.88], [0.5, 1.08], [0.14, 0.12]],
      [[1.26, 1.4], [1.46, 1.1], [1.56, 0.72]],
      [[1.38, 1.92], [1.5, 1.7]],
      [[1.62, 2], [1.74, 1.78]],
    ],
  },
  歩: {
    wide: 1.94,
    strokes: [
      [[0.94, 1.94], [0.93, 1.6], [0.93, 1.3]],
      [[0.95, 1.64], [1.2, 1.67], [1.44, 1.69]],
      [[0.5, 1.68], [0.49, 1.48], [0.49, 1.28]],
      [[0.1, 1.24], [0.9, 1.28], [1.78, 1.32]],
      [[0.94, 1.16], [0.94, 0.84], [0.92, 0.5], [0.8, 0.58]],
      [[0.56, 1], [0.44, 0.76], [0.22, 0.56]],
      [[1.26, 1.04], [1.44, 0.88], [1.58, 0.7]],
      [[1.5, 0.62], [1.02, 0.2], [0.3, -0.06]],
    ],
  },
  だ: {
    wide: 1.86,
    strokes: [
      [[0.12, 1.4], [0.56, 1.46], [1, 1.56]],
      [[0.62, 1.9], [0.5, 1.12], [0.16, 0.1]],
      [[0.84, 1], [1.16, 1.06], [1.46, 1]],
      [[0.8, 0.52], [0.84, 0.18], [1.18, 0.06], [1.6, 0.14]],
      [[1.36, 1.86], [1.48, 1.64]],
      [[1.6, 1.94], [1.72, 1.72]],
    ],
  },
  す: {
    wide: 1.72,
    strokes: [
      [[0.1, 1.42], [0.8, 1.5], [1.62, 1.6]],
      [[0.94, 1.92], [0.97, 1.3], [0.92, 0.84], [0.7, 0.66], [0.56, 0.86], [0.74, 1.08], [0.98, 0.94], [1, 0.5], [0.82, 0.1], [0.5, -0.16]],
    ],
  },
};

const curve = (points: Dot[], steps = 8): Dot[] => {
  if (points.length < 3) return Array.from({ length: 4 }, (_, index) => [points[0]![0] + ((points[1]![0] - points[0]![0]) * index) / 3, points[0]![1] + ((points[1]![1] - points[0]![1]) * index) / 3]);
  const all: Dot[] = [];
  for (let index = 0; index < points.length - 1; index++) {
    const [a, b, c, d] = [points[Math.max(0, index - 1)]!, points[index]!, points[index + 1]!, points[Math.min(points.length - 1, index + 2)]!];
    for (let step = index ? 1 : 0; step <= steps; step++) {
      const t = step / steps;
      all.push([0, 1].map((axis) => 0.5 * (2 * b[axis]! + (c[axis]! - a[axis]!) * t + (2 * a[axis]! - 5 * b[axis]! + 4 * c[axis]! - d[axis]!) * t * t + (3 * b[axis]! - a[axis]! - 3 * c[axis]! + d[axis]!) * t ** 3)) as Dot);
    }
  }
  return all;
};

const kana = (text: string): Word => {
  const { wide, strokes } = KANA[text]!;
  return { end: wide, strokes: strokes.map((stroke, index) => ({ points: curve(stroke), u: index / strokes.length, long: 0.8 / strokes.length })) };
};

export const wordOf = (text: string, seed: number): Word => {
  if (KANA[text]) return kana(text);
  const script = write(text, { seed });
  const strokes: Stroke[] = [];
  let open: { points: Dot[]; from: number; to: number } | undefined;
  const close = () => {
    if (open && open.points.length > 1) strokes.push({ points: open.points, u: open.from, long: open.to - open.from });
    open = undefined;
  };
  for (const dot of script.path) {
    if (dot.up) {
      close();
      continue;
    }
    open ??= { points: [], from: dot.u, to: dot.u };
    open.points.push([dot.x, dot.y]);
    open.to = dot.u;
  }
  close();
  for (const extra of script.extras) strokes.push({ points: extra.points, u: Math.min(0.97, extra.u), long: 0.03 });
  return { strokes, end: script.end };
};

export const ink = (trace: Trace, word: Word, x: number, y: number, scale: number, birth: (u: number) => number) => {
  for (const { points, u, long } of word.strokes) {
    points.forEach(([px, py], index) => trace.add(x + px * scale, y + py * scale, 1, birth(u + (long * index) / Math.max(1, points.length - 1))));
    trace.lift();
  }
};

export const penned = (text: string, seed: number, from: number, to: number, place: (px: number, py: number) => [number, number]): { steps: Step[]; end: number } => {
  const script = write(text, { seed });
  const strokes: Array<Array<{ x: number; y: number; u: number }>> = [];
  let open: Array<{ x: number; y: number; u: number }> | undefined;
  for (const dot of script.path) {
    if (dot.up || !open) {
      open = [];
      strokes.push(open);
    }
    const [x, y] = place(dot.x, dot.y);
    open.push({ x, y, u: dot.u });
  }
  const share = script.extras.length ? 0.84 : 1;
  const long = to - from;
  const steps = strokes
    .filter((stroke) => stroke.length > 2)
    .flatMap((stroke): Step[] => [{ sec: from + stroke[0]!.u * long * share, x: stroke[0]!.x, y: stroke[0]!.y, up: true }, ...stroke.map(({ x, y, u }) => ({ sec: from + u * long * share, x, y, up: false }))]);
  script.extras.forEach((extra, index) => {
    const part = (1 - share) / script.extras.length;
    const start = from + (share + index * part + part * 0.4) * long;
    extra.points.forEach(([px, py], at) => {
      const [x, y] = place(px, py);
      steps.push({ sec: start + (at / Math.max(1, extra.points.length - 1)) * part * 0.6 * long, x, y, up: at === 0 });
    });
  });
  return { steps, end: script.end };
};

export const inked = (trace: Trace, steps: Step[]) => {
  let down = false;
  for (const step of steps) {
    if (step.up) {
      if (down) trace.lift();
      down = false;
      continue;
    }
    trace.add(step.x, step.y, 1, step.sec);
    down = true;
  }
  trace.lift();
};

export const nibAt = (steps: Step[], sec: number, rest: number): Nib => {
  let low = 0;
  let high = steps.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (steps[mid]!.sec <= sec) low = mid;
    else high = mid;
  }
  const [a, b] = [steps[low]!, steps[high]!];
  const t = b.sec > a.sec ? Math.max(0, Math.min(1, (sec - a.sec) / (b.sec - a.sec))) : 1;
  const eased = b.up ? t * t * (3 - 2 * t) : t;
  return { x: a.x + (b.x - a.x) * eased, y: a.y + (b.y - a.y) * eased, up: b.up ? Math.min(1, ((b.sec - a.sec) / HOP) * 4 * t * (1 - t)) : rest };
};
