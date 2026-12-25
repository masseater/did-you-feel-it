import { write } from "../../mv/stage/src/hand.ts";
import { Trace } from "../../mv/stage/src/trace.ts";
import { smooth } from "../../mv/stage/src/track.ts";
import type { Score } from "./score.ts";
import { BASE, EDGE, LEFT, SWING, WIDE } from "./sheet.ts";

export const WORDS = ["Did", "You", "Feel", "It"];
export const SCALE = 330;

const SPACE = 0.7;
const HOP = 0.12;
const TREMBLE = 250;
const RUN = 640;

type Dot = { sec: number; x: number; y: number; up: boolean };

export type Pen = { x: number; y: number; up: number };

const extraOf = (score: Score, kind: string, last = false) => {
  const found = score.extras.filter((extra) => extra.kind === kind);
  return last ? found.at(-1) : found[0];
};

export class Closing {
  readonly dots: Dot[] = [];
  readonly asked: number;
  readonly from: number;
  readonly written: number;
  readonly still: number;
  readonly sea: number;
  readonly dark: number;
  readonly ink = new Trace();
  readonly right: number;

  constructor(score: Score) {
    const title = extraOf(score, "title")!;
    const ends = score.rows.at(-1)!.end;
    this.asked = extraOf(score, "voice", true)?.at ?? ends + 1.3;
    this.from = title.at;
    this.written = title.written!;
    this.still = title.until;
    this.sea = extraOf(score, "sea")?.at ?? title.until;
    this.dark = extraOf(score, "knock")?.at ?? score.seconds;
    const starts = title.words!;
    let x = LEFT;
    WORDS.forEach((word, index) => {
      const script = write(word, { seed: 41 + index * 6, plain: true });
      const from = starts[index]!;
      const to = index < WORDS.length - 1 ? starts[index + 1]! - 0.2 : this.written;
      const place = (px: number, py: number): [number, number] => [x + px * SCALE, BASE + py * SCALE];
      const strokes: Array<Array<{ x: number; y: number; u: number }>> = [];
      let open: Array<{ x: number; y: number; u: number }> | undefined;
      for (const dot of script.path) {
        if (dot.up || !open) {
          open = [];
          strokes.push(open);
        }
        const [px, py] = place(dot.x, dot.y);
        open.push({ x: px, y: py, u: dot.u });
      }
      const kept = strokes.filter((stroke) => stroke.length > 2);
      const share = script.extras.length ? 0.84 : 1;
      const long = to - from;
      for (const stroke of kept) {
        this.dots.push({ sec: from + stroke[0]!.u * long * share, x: stroke[0]!.x, y: stroke[0]!.y, up: true });
        for (const dot of stroke) this.dots.push({ sec: from + dot.u * long * share, x: dot.x, y: dot.y, up: false });
      }
      script.extras.forEach((extra, place_) => {
        const part = (1 - share) / script.extras.length;
        const start = from + (share + place_ * part + part * 0.4) * long;
        extra.points.forEach(([px, py], at) => {
          const [ex, ey] = place(px, py);
          this.dots.push({ sec: start + (at / Math.max(1, extra.points.length - 1)) * part * 0.6 * long, x: ex, y: ey, up: at === 0 });
        });
      });
      x += (script.end + SPACE) * SCALE;
    });
    const tail = x - SPACE * SCALE + 90;
    this.dots.push({ sec: this.written - 0.001, x: tail, y: BASE, up: true });
    const count = Math.ceil((this.still - this.written - 0.05) * 480);
    for (let step = 0; step <= count; step++) {
      const since = step / 480;
      this.dots.push({ sec: this.written + since, x: tail + RUN * since, y: BASE + TREMBLE * Math.sin(since * Math.PI * 2 * SWING) * 0.5 ** (since * SWING), up: false });
    }
    this.right = this.dots.at(-1)!.x;
    let down = false;
    for (const dot of this.dots) {
      if (dot.up) {
        if (down) this.ink.lift();
        down = false;
        continue;
      }
      this.ink.add(dot.x, dot.y, 1, dot.sec);
      down = true;
    }
    this.ink.lift();
  }

  pen(sec: number): Pen {
    const { dots } = this;
    const first = dots[0]!;
    if (sec <= first.sec) {
      const t = smooth(this.asked + 0.3, first.sec - 0.02, sec);
      return { x: EDGE + (first.x - EDGE) * t, y: BASE + (first.y - BASE) * smooth(first.sec - 0.22, first.sec, sec), up: smooth(first.sec - 0.24, first.sec - 0.14, sec) * smooth(first.sec, first.sec - 0.06, sec) };
    }
    let low = 0;
    let high = dots.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (dots[mid]!.sec <= sec) low = mid;
      else high = mid;
    }
    const [a, b] = [dots[low]!, dots[high]!];
    const t = b.sec > a.sec ? Math.max(0, Math.min(1, (sec - a.sec) / (b.sec - a.sec))) : 1;
    const eased = b.up ? t * t * (3 - 2 * t) : t;
    return { x: a.x + (b.x - a.x) * eased, y: a.y + (b.y - a.y) * eased, up: b.up ? Math.min(1, ((b.sec - a.sec) / HOP) * 4 * t * (1 - t)) : smooth(this.still - 0.02, this.still + 0.35, sec) * 1.6 };
  }
}
