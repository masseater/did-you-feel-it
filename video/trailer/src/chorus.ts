import type { Trace } from "../../mv/stage/src/trace.ts";
import { inked, nibAt, penned, type Nib, type Step } from "./pen.ts";
import type { Score, Sung } from "./score.ts";
import { baseOf, DROP, REST, sweepOf } from "./sheet.ts";

const SCALE = 80;
const FROM = 4745;
const LOW = 120;
const LEADING = 2.55;
const SPACE = 0.62;
const FLY = 0.05;
const LIFT = 0.012;
const BACK = 0.06;

export class Chorus {
  readonly line: number;
  readonly from: number;
  readonly until: number;
  readonly box: { from: [number, number]; to: [number, number] };
  private readonly words: Step[] = [];
  private readonly steps: Step[];

  constructor(score: Score, { track, words, until }: Sung, lines: string[], seed: number) {
    const line = (this.line = score.rows.findIndex((row) => row.track === track));
    const row = score.rows[line]!;
    const base = baseOf(line);
    const sweep = sweepOf(row, until);
    this.from = row.drop;
    this.until = until;
    let count = 0;
    let right = FROM;
    lines.forEach((text, place) => {
      const y = base + LOW + (lines.length - 1 - place) * SCALE * LEADING;
      let x = FROM;
      text.split(" ").forEach((word, turn) => {
        const left = x;
        const start = words[count]![1] + (count ? 0 : FLY);
        const next = words[++count]?.[1];
        const { steps, end } = penned(word, seed + place * 11 + turn * 5, start, next === undefined ? sweep - BACK : next - LIFT, (px, py) => [left + px * SCALE, y + py * SCALE]);
        this.words.push(...steps);
        right = Math.max(right, left + end * SCALE);
        x += (end + SPACE) * SCALE;
      });
    });
    this.box = { from: [FROM, base + LOW], to: [right, base + LOW + ((lines.length - 1) * LEADING + 1.7) * SCALE] };
    this.steps = [{ sec: this.from, x: DROP, y: base, up: false }, ...this.words, { sec: sweep, x: DROP, y: base, up: true }, { sec: until, x: REST, y: base, up: false }];
  }

  write(trace: Trace) {
    inked(trace, this.words);
  }

  nib(sec: number): Nib {
    return nibAt(this.steps, sec, 0);
  }
}
