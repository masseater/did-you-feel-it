import { Trace } from "../../mv/stage/src/trace.ts";
import { smooth } from "../../mv/stage/src/track.ts";
import { inked, nibAt, penned, type Nib, type Step } from "./pen.ts";
import type { Score } from "./score.ts";
import { BASE, EDGE, LEFT, SWING, WIDE } from "./sheet.ts";

export const WORDS = ["Did", "You", "Feel", "It"];
export const SCALE = 330;

const SPACE = 0.7;
const TREMBLE = 250;
const RUN = 640;

const extraOf = (score: Score, kind: string, last = false) => {
  const found = score.extras.filter((extra) => extra.kind === kind);
  return last ? found.at(-1) : found[0];
};

export class Closing {
  readonly steps: Step[] = [];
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
      const left = x;
      const { steps, end } = penned(word, 41 + index * 6, starts[index]!, index < WORDS.length - 1 ? starts[index + 1]! - 0.2 : this.written, (px, py) => [left + px * SCALE, BASE + py * SCALE]);
      this.steps.push(...steps);
      x += (end + SPACE) * SCALE;
    });
    const tail = x - SPACE * SCALE + 90;
    this.steps.push({ sec: this.written - 0.001, x: tail, y: BASE, up: true });
    const count = Math.ceil((this.still - this.written - 0.05) * 480);
    for (let step = 0; step <= count; step++) {
      const since = step / 480;
      this.steps.push({ sec: this.written + since, x: tail + RUN * since, y: BASE + TREMBLE * Math.sin(since * Math.PI * 2 * SWING) * 0.5 ** (since * SWING), up: false });
    }
    this.right = this.steps.at(-1)!.x;
    inked(this.ink, this.steps);
  }

  pen(sec: number): Nib {
    const { steps } = this;
    const first = steps[0]!;
    if (sec <= first.sec) {
      const t = smooth(this.asked + 0.3, first.sec - 0.02, sec);
      return { x: EDGE + (first.x - EDGE) * t, y: BASE + (first.y - BASE) * smooth(first.sec - 0.22, first.sec, sec), up: smooth(first.sec - 0.24, first.sec - 0.14, sec) * smooth(first.sec, first.sec - 0.06, sec) };
    }
    return nibAt(steps, sec, smooth(this.still - 0.02, this.still + 0.35, sec) * 1.6);
  }
}
