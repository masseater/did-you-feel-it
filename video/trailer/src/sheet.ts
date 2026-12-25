import type { Row, Score } from "./score.ts";

export const SIZE = 300;
export const PITCH = 622;
export const WIDE = 8700;
export const SEAM = 190;
export const ROUND = WIDE + SEAM;
export const MARGIN = 170;
export const EDGE = 26;
export const LEFT = 130;
export const HEAD = 1240;
export const DROP = 4560;
export const END = 8310;
export const REST = 5735;
export const WAIT = 150;
export const LINES = 13;
export const LAST = LINES - 1;
export const TOP = PITCH + 90;
export const BASE = -(LAST - 1) * PITCH - 860;
export const FOOT = TOP - WIDE;
export const SWING = 5.8;

export const headOf = (row: Row) => (row.wait ? HEAD : HEAD + 230);
export const baseOf = (line: number) => (line < LAST ? -line * PITCH : BASE);
export const knockOf = (row: Row) => DROP - row.wait * WAIT;

export const TOUCH = 0.12;

const RATE = 960;
const WRITING = 0.5;
const CREEP = 50;
const HASTE = 1.15;
const RUN = 1.22;
const FEED = 0.42;
const SWEEP = 2;

export const along = (row: Row, sec: number) => Math.max(0, (sec - row.drop) / (row.end - row.drop)) ** RUN;

export const sungIn = (score: Score, row: Row) => score.sung.find((one) => one.track === row.track && one.until < row.end);
export const sweepOf = (row: Row, until: number) => until - SWEEP * row.step;

export type Spot = { x: number; y: number; line: number };

export class Path {
  readonly count: number;
  private readonly fars: Float64Array;
  private readonly rises: Float64Array;

  constructor(
    readonly score: Score,
    rise: (line: number, sec: number, x: number) => number,
  ) {
    const { rows, seconds } = score;
    this.count = Math.ceil(seconds * RATE) + 2;
    this.fars = new Float64Array(this.count);
    this.rises = new Float64Array(this.count);
    for (let index = 0; index < this.count; index++) {
      const sec = index / RATE;
      const line = this.lineOf(sec);
      const row = rows[line];
      const x = row ? this.inside(row, line, sec) : this.closing(sec);
      this.fars[index] = line * ROUND + x;
      this.rises[index] = row ? rise(line, sec, x) : 0;
    }
  }

  get speed() {
    const row = this.score.rows[0]!;
    return (headOf(row) - EDGE) / (row.from - TOUCH);
  }

  lineOf(sec: number) {
    const { rows } = this.score;
    if (sec < rows[0]!.from) return 0;
    for (let line = 0; line < rows.length; line++) if (sec < this.leave(line)) return line;
    return rows.length;
  }

  leave(line: number) {
    const row = this.score.rows[line]!;
    const next = this.score.rows[line + 1]?.from ?? row.end + 1.6;
    return Math.max(row.end + 0.2, next - FEED);
  }

  private inside(row: Row, line: number, sec: number) {
    const knock = knockOf(row);
    const head = headOf(row);
    if (sec < row.from) {
      if (line === 0) return EDGE + (head - EDGE) * ((sec - TOUCH) / (row.from - TOUCH));
      const start = this.leave(line - 1);
      const t = Math.max(0, (sec - start) / (row.from - start));
      return -SEAM / 2 + (head + SEAM / 2) * (1 - (1 - t) ** 2.2);
    }
    if (sec < row.knock) {
      const since = sec - row.from;
      if (!row.wait) return head + ((knock - head) * since) / (row.knock - row.from);
      if (since < WRITING) return head + (CREEP * since) / WRITING;
      return head + CREEP + (knock - head - CREEP) * ((since - WRITING) / (row.knock - row.from - WRITING)) ** HASTE;
    }
    if (sec < row.drop) return knock + ((DROP - knock) * (sec - row.knock)) / (row.drop - row.knock);
    const sung = sungIn(this.score, row);
    if (sec < row.end) return sung ? this.held(row, sung.until, sec) : DROP + (END - DROP) * along(row, sec);
    const leave = this.leave(line);
    const t = Math.min(1, (sec - row.end) / (leave - row.end));
    const pace = (sung ? (END - REST) / (row.end - sung.until) : (RUN * (END - DROP)) / (row.end - row.drop)) * (leave - row.end);
    const span = WIDE + SEAM / 2 - END;
    return END + Math.min(span, pace) * t + Math.max(0, span - pace) * t ** 4;
  }

  private held(row: Row, until: number, sec: number) {
    const sweep = sweepOf(row, until);
    if (sec < sweep) return DROP;
    if (sec < until) return DROP + ((REST - DROP) * (sec - sweep)) / (until - sweep);
    return REST + ((END - REST) * (sec - until)) / (row.end - until);
  }

  private closing(sec: number) {
    const from = this.leave(this.score.rows.length - 1);
    const t = Math.min(1, (sec - from) / 0.6);
    return -SEAM / 2 + (EDGE + SEAM / 2) * (1 - (1 - t) ** 2.2);
  }

  private read(list: Float64Array, sec: number) {
    const place = Math.max(0, Math.min(this.count - 1.001, sec * RATE));
    const low = Math.floor(place);
    return list[low]! + (list[low + 1]! - list[low]!) * (place - low);
  }

  far(sec: number) {
    return this.read(this.fars, sec);
  }

  rise(sec: number) {
    return this.rises[Math.max(0, Math.min(this.count - 1, Math.round(sec * RATE)))]!;
  }

  still(sec: number) {
    return this.far(sec) === this.far(sec - 1 / RATE);
  }

  spot(sec: number): Spot {
    const line = this.lineOf(sec);
    return { x: this.far(sec) - line * ROUND, y: baseOf(line) + this.rise(sec), line };
  }
}
