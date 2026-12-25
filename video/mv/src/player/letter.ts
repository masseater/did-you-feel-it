import { write, type Script } from "../../stage/src/hand.ts";
import type { Trace } from "../../stage/src/trace.ts";

type Spot = [number, number];
type Word = { script: Script; x: number; row: number };

const SPACE = 0.66;

export type Text = { words: Word[]; rows: number; wide: number; scale: number };

export const lay = (text: string, scale: number, room = Infinity, seed = 3): Text => {
  const words: Word[] = [];
  let x = 0;
  let row = 0;
  let wide = 0;
  text.split(" ").forEach((word, index) => {
    const script = write(word, { seed: seed + index * 5, plain: true });
    if (x > 0 && (x + script.wide) * scale > room) {
      x = 0;
      row++;
    }
    words.push({ script, x, row });
    wide = Math.max(wide, (x + script.wide) * scale);
    x += script.end + SPACE;
  });
  return { words, rows: row + 1, wide, scale };
};

const draw = (trace: Trace, dots: Spot[], fine: number, birth: number) => {
  let last: Spot | undefined;
  dots.forEach((dot, index) => {
    if (last && index < dots.length - 1 && Math.hypot(dot[0] - last[0], dot[1] - last[1]) < fine) return;
    trace.add(dot[0], dot[1], 1, birth);
    last = dot;
  });
  trace.lift();
};

export const pen = (trace: Trace, text: Text, x: number, y: number, options: { step?: number; fine?: number; birth?: number } = {}) => {
  const { scale } = text;
  const { step = 2.9 * scale, fine = 1.5, birth = -1e6 } = options;
  for (const { script, x: place, row } of text.words) {
    const spot = (px: number, py: number): Spot => [x + (place + px) * scale, y - row * step + py * scale];
    let run: Spot[] = [];
    for (const dot of script.path) {
      if (dot.up) {
        if (run.length > 1) draw(trace, run, fine, birth);
        run = [];
      }
      run.push(spot(dot.x, dot.y));
    }
    if (run.length > 1) draw(trace, run, fine, birth);
    for (const extra of script.extras) draw(trace, extra.points.map(([px, py]) => spot(px, py)), fine, birth);
  }
};
