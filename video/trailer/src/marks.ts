import { Cast } from "../../mv/stage/src/cast.ts";
import type { Prop } from "../../mv/stage/src/figure.ts";
import type { Moves } from "../../mv/stage/src/pose.ts";
import { Trace } from "../../mv/stage/src/trace.ts";
import { clamp, smooth } from "../../mv/stage/src/track.ts";
import { HANG, PLAYS } from "./rows.ts";
import { tonics, type Row, type Score } from "./score.ts";
import type { Closing } from "./closing.ts";
import { ink, wordOf } from "./pen.ts";
import { BASE, baseOf, HEAD, headOf, knockOf, LEFT, SWING, TOUCH, WIDE, type Path } from "./sheet.ts";

export const TITLES = [
  ["Ten-Kilometre", "Clarinet"],
  ["Thirty", "a Second"],
  ["Saturated"],
  ["Fourteen", "Months"],
  ["Seven", "Passes"],
  ["Nine Days"],
  ["P′"],
  ["Caused by", "Dancing"],
  ["Twelve Bars", "Off Mayotte"],
  ["Two Slips", "a Day"],
  ["Every Day", "Sunday"],
  ["Still", "Ringing"],
];

export type Mark = { line: number; trail: boolean; loud: boolean; prop?: Prop };

export class Crowd {
  readonly cast = new Cast();
  readonly marks: Mark[] = [];
}

export const crowdOf = (score: Score, path: Path, moves: Moves) => {
  const crowd = new Crowd();
  score.rows.forEach((row, line) => {
    for (const shot of PLAYS[line]!({ score, row, line, path, moves })) {
      const { sec, strike, pose, x, y, flip, size, bold, thin, body, shade, trail, prop } = shot;
      crowd.cast.expose({ pose, x, y, size, flip, birth: sec, until: sec + 0.02, bold, thin, body, shade, fade: 0.3, group: line, strike });
      crowd.marks.push({ line, trail, loud: bold > 6, ...(prop ? { prop } : {}) });
    }
  });
  return crowd;
};

const GAP = 0.62;

export const lettering = (trace: Trace, text: string, x: number, y: number, scale: number, seed: number, birth: (u: number) => number = () => -1e6) => {
  const words = text.split(" ").map((word, index) => wordOf(word, seed + index * 5));
  const wide = words.reduce((sum, word) => sum + word.end + GAP, -GAP);
  let before = 0;
  for (const word of words) {
    const from = before;
    ink(trace, word, x + from * scale, y, scale, (u) => birth((from + u * word.end) / wide));
    before += word.end + GAP;
  }
  return wide * scale;
};

export const lengthOf = (text: string, seed: number) => lettering(new Trace(), text, 0, 0, 1, seed);

const COLUMN = HEAD - LEFT - 70;
const LARGE = 104;
const LEADING = 2.55;

export const titles = (score: Score, options: { lead?: number; long?: number } = {}) => {
  const { lead = 0.12, long = 0.62 } = options;
  const trace = new Trace();
  TITLES.forEach((lines, line) => {
    const row = score.rows[line];
    const seed = line * 7 + 3;
    const scale = Math.min(LARGE, COLUMN / Math.max(...lines.map((text) => lengthOf(text, seed))));
    const total = lines.reduce((sum, text) => sum + text.length, 0);
    let written = 0;
    lines.forEach((text, index) => {
      const from = written / total;
      const part = text.length / total;
      written += text.length;
      const birth = row ? (u: number) => row.from - lead + (from + u * part) * long : undefined;
      lettering(trace, text, LEFT, baseOf(line) + 96 + (lines.length - 1 - index) * scale * LEADING, scale, seed, birth);
    });
  });
  return trace;
};

const NOTE = 54;
const OVER = 232;

export const notes = (score: Score, path: Path) => {
  const trace = new Trace();
  for (const { track, words } of score.notes) {
    const line = score.rows.findIndex((row) => row.track === track);
    const row = score.rows[line]!;
    const silent = words[0]![1] > row.knock;
    const close = track === 11;
    const drawn = words.map(([text], index) => wordOf(text, line * 13 + index * 5 + 2));
    const gap = close ? 0.12 : GAP;
    const long = drawn.reduce((sum, word) => sum + word.end + gap, -gap);
    const scale = silent ? 84 : Math.min(close ? 58 : NOTE, (knockOf(row) - headOf(row) - 120) / long);
    let x = headOf(row) + 40;
    words.forEach(([, sec], index) => {
      const word = drawn[index]!;
      const pace = Math.min(0.3, (words[index + 1]?.[1] ?? sec + 0.34) - sec);
      if (silent) x = path.spot(sec).x;
      const y = baseOf(line) + (silent ? 44 : line === 6 ? OVER - 60 : OVER);
      ink(trace, word, x, y, scale, (u) => sec + u * pace);
      x += (word.end + gap) * scale;
    });
  }
  return trace;
};

const damped = (since: number) => Math.sin(since * Math.PI * 2 * SWING) * 0.5 ** (since * SWING);

const swingOf = (score: Score, row: Row) => {
  const hits = score.hits(row, ["kick", "snare"], { from: row.drop - 0.01, to: row.end - 0.05 });
  return (sec: number) => {
    let sum = 0;
    for (const hit of hits) {
      const since = sec - hit.sec;
      if (since < 0 || since > 0.7) continue;
      sum += (0.45 + 0.55 * hit.vel) * damped(since);
    }
    return sum;
  };
};

const dice = (index: number) => {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

const STROKE = 8.5;
const FINE = 480;
const TALL = 205;
const NARROW = 26;

export const signal = (score: Score, path: Path, line: number) => {
  const row = score.rows[line]!;
  const until = row.knock;
  const cells = Array.from({ length: Math.max(1, Math.ceil((until - row.from) * 100)) }, (_, index) => score.loud(row.from + index / 100)).sort((a, b) => a - b);
  const most = Math.max(0.02, cells[Math.floor(cells.length * 0.94)]!);
  return (sec: number, stroke: number) => {
    const enter = smooth(row.from - 0.02, row.from + 0.1, sec);
    return (6 + TALL * (line === 6 ? 0.42 : 1) * Math.min(1.18, score.loud(sec) / most) ** 0.72 * (0.42 + 0.58 * dice(stroke + line * 1000))) * enter * smooth(0, 0.03, until - sec);
  };
};

const VOICE = 62;
const RINGING = 88;

export const groundLine = (score: Score, path: Path) => {
  const trace = new Trace();
  const starts: number[] = [];
  const spoken = Array.from({ length: Math.ceil(score.rows[0]!.from * 100) }, (_, index) => score.loud(index / 100)).reduce((most, loud) => Math.max(most, loud), 0.02);
  score.rows.forEach((row, line) => {
    starts.push(trace.count);
    const swing = swingOf(score, row);
    const tall = signal(score, path, line);
    const loose = line === 10 ? 0.32 : 1;
    const rung = row.wait ? Infinity : (tonics(score).at(-1) ?? row.drop) + 0.3;
    const from = line ? path.leave(line - 1) : TOUCH;
    const to = path.leave(line);
    let last = -1e9;
    let stroke = 0;
    for (let index = Math.ceil(from * FINE); index < to * FINE; index++) {
      const sec = index / FINE;
      const { x, y, line: now } = path.spot(sec);
      if (now !== line || x < NARROW || x > WIDE - NARROW) continue;
      if (row.wait > 0 && sec < row.knock - 0.004) {
        if (x < HEAD) {
          if (x - last > (line ? 30 : STROKE * 0.6)) {
            stroke++;
            trace.add(x, y, line ? 0 : (stroke % 2 ? 1 : -1) * VOICE * Math.min(1, score.loud(sec) / spoken) ** 0.7 * (0.5 + 0.5 * dice(stroke)), sec);
            last = x;
          }
          continue;
        }
        if (x - last < STROKE) continue;
        last = x;
        stroke++;
        trace.add(x, y, (stroke % 2 ? 1 : -1) * tall(sec, stroke), sec);
        continue;
      }
      if (sec > rung && sec < row.drop - 0.002) {
        if (x - last < STROKE) continue;
        last = x;
        stroke++;
        trace.add(x, y, (stroke % 2 ? 1 : -1) * (4 + RINGING * clamp((score.loud(sec) - 0.1) / 0.26) ** 1.4) * (0.6 + 0.4 * dice(stroke)) * smooth(rung, rung + 0.4, sec), sec);
        continue;
      }
      if (sec < row.drop - 0.002) {
        if (x - last < 20) continue;
        last = x;
        trace.add(x, y, row.wait ? 0 : score.wave(sec) * 30, sec);
        continue;
      }
      const after = sec - row.end - 0.1;
      const settle = after > 0 ? 170 * damped(after) : 0;
      const live = smooth(row.end + 0.12, row.end, sec);
      const wave = line === 2 && sec < row.end + 0.05 ? clamp(score.wave(sec) * 5, -1, 1) * 112 : score.wave(sec) * 30 * loose * live + swing(sec) * 78 * loose + settle;
      trace.add(x, y, wave, sec);
    }
    trace.lift(4);
  });
  return { trace, starts };
};

export const knocks = (score: Score) => {
  const trace = new Trace();
  score.rows.forEach((row, line) => {
    if (row.wait === 0) return;
    const x = knockOf(row);
    const down = line === 6 ? -1 : 1;
    const y = baseOf(line) + (line === 6 ? HANG : 0);
    for (const [dx, low, high] of [[0, -190, 420], [11, -110, 330], [-9, -80, 250]] as const) {
      trace.add(x + dx, y + low * down, 1, row.knock);
      trace.add(x + dx * 0.6, y + ((low + high) / 2) * down, 1, row.knock);
      trace.add(x + dx * 0.4, y + high * down, 1, row.knock);
      trace.lift();
    }
  });
  return trace;
};

export const NAME = "Proof Mass";

export const signature = (closing: Closing) => {
  const trace = new Trace();
  const wide = lengthOf(NAME, 17) * LARGE;
  lettering(trace, NAME, WIDE - LEFT - wide, BASE + 96, LARGE, 17, () => closing.sea);
  return trace;
};
