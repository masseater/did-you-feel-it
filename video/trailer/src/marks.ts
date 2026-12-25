import { Cast, type Exposure } from "../../mv/stage/src/cast.ts";
import type { Prop } from "../../mv/stage/src/figure.ts";
import type { Moves } from "../../mv/stage/src/pose.ts";
import { Trace } from "../../mv/stage/src/trace.ts";
import { clamp, smooth } from "../../mv/stage/src/track.ts";
import { damped, dice, HANG, recordOf, SOLID } from "./records.ts";
import { dancing, PLAYS, sheared, singing, type Desk, type Shot } from "./rows.ts";
import { tonics, type Row, type Score } from "./score.ts";
import { Chorus } from "./chorus.ts";
import type { Closing } from "./closing.ts";
import { ink, wordOf } from "./pen.ts";
import { BASE, baseOf, HEAD, headOf, knockOf, LEFT, sungIn, TOUCH, WIDE, type Path } from "./sheet.ts";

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
  private readonly exposures: Exposure[] = [];

  add(exposure: Exposure, mark: Mark) {
    this.exposures.push(exposure);
    this.cast.expose(exposure);
    this.marks.push(mark);
  }

  swayed(lean: number) {
    const cast = new Cast();
    for (const one of this.exposures) cast.expose({ ...one, pose: sheared(one.pose.slice(), lean * (one.flip ?? 1)) });
    return cast;
  }
}

export const place = (crowd: Crowd, shots: Shot[], line: number) => {
  for (const { sec, strike, pose, x, y, flip, size, bold, thin, body, shade, trail, prop } of shots) {
    crowd.add({ pose, x, y, size, flip, birth: sec, until: sec + 0.02, bold, thin, body, shade, fade: 0.3, group: line, strike }, { line, trail, loud: bold > 6, ...(prop ? { prop } : {}) });
  }
};

export const crowdOf = (score: Score, path: Path, moves: Moves) => {
  const crowd = new Crowd();
  score.rows.forEach((row, line) => {
    const desk: Desk = { score, row, line, path, moves };
    const sung = sungIn(score, row);
    place(crowd, sung ? [...singing(desk, sung.until), ...dancing({ ...desk, row: { ...row, drop: sung.until } })] : PLAYS[line]!(desk), line);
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

const COLUMN = HEAD - LEFT - 130;
const LARGE = 104;
const LEADING = 2.55;

const seedOf = (line: number) => line * 7 + 3;

export const chorusOf = (score: Score) => {
  const line = score.rows.findIndex((row) => sungIn(score, row));
  return line < 0 ? undefined : new Chorus(score, sungIn(score, score.rows[line]!)!, TITLES[line]!, seedOf(line));
};

export const titleOf = (line: number) => {
  const lines = TITLES[line]!;
  const long = Math.max(...lines.map((text) => lengthOf(text, seedOf(line))));
  const scale = Math.min(LARGE, COLUMN / long);
  return { scale, from: [LEFT, baseOf(line) + 96] as const, to: [LEFT + long * scale, baseOf(line) + 96 + ((lines.length - 1) * LEADING + 1.7) * scale] as const };
};

export const EARLY = 0.12;
const LONG = 0.4;

export const titles = (score: Score, chorus?: Chorus) => {
  const trace = new Trace();
  TITLES.forEach((lines, line) => {
    if (chorus?.line === line) return chorus.write(trace);
    const row = score.rows[line];
    const seed = seedOf(line);
    const { scale } = titleOf(line);
    const total = lines.reduce((sum, text) => sum + text.length, 0);
    let written = 0;
    lines.forEach((text, index) => {
      const from = written / total;
      const part = text.length / total;
      written += text.length;
      const birth = row ? (u: number) => row.from - EARLY + (from + u * part) * LONG : undefined;
      lettering(trace, text, LEFT, baseOf(line) + 96 + (lines.length - 1 - index) * scale * LEADING, scale, seed, birth);
    });
  });
  return trace;
};

const NOTE = 54;
const OVER = 232;
const AHEAD = 110;

export const notes = (score: Score, path: Path) => {
  const trace = new Trace();
  for (const { track, words } of score.notes) {
    const line = score.rows.findIndex((row) => row.track === track);
    const row = score.rows[line]!;
    const silent = words[0]![1] > row.knock;
    const drawn = words.map(([text], index) => wordOf(text, line * 13 + index * 5 + 2));
    const gap = track === 11 ? 0.12 : GAP;
    const start = Math.max(headOf(row) + 40, path.spot(words[0]![1]).x + AHEAD);
    const long = drawn.reduce((sum, word) => sum + word.end + gap, -gap);
    const scale = silent ? 84 : Math.min(track === 11 ? 58 : NOTE, (knockOf(row) - 60 - start) / long);
    let free = start;
    const places = words.map(([, sec], index) => {
      const x = silent ? path.spot(sec).x : free;
      free = x + (drawn[index]!.end + gap) * scale;
      return x;
    });
    const y = baseOf(line) + (silent ? 44 : line === 6 ? OVER - 60 : OVER);
    words.forEach(([, sec], index) => {
      const pace = Math.min(0.3, (words[index + 1]?.[1] ?? sec + 0.34) - sec);
      ink(trace, drawn[index]!, places[index]!, y, scale, (u) => sec + u * pace);
    });
  }
  return trace;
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
  const heavy = new Trace();
  const spoken = Array.from({ length: Math.ceil(score.rows[0]!.from * 100) }, (_, index) => score.loud(index / 100)).reduce((most, loud) => Math.max(most, loud), 0.02);
  score.rows.forEach((row, line) => {
    const { wave: record, jagged, settles } = recordOf(score, row, line);
    const tall = signal(score, path, line);
    const rung = row.wait ? Infinity : (tonics(score).at(-1) ?? row.drop) + 0.3;
    const from = line ? path.leave(line - 1) : TOUCH;
    const to = path.leave(line);
    let last = -1e9;
    let stroke = 0;
    for (let index = Math.ceil(from * FINE); index < to * FINE; index++) {
      const sec = index / FINE;
      if (path.still(sec)) continue;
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
      const past = settles ? sec - row.end - 0.1 : 0;
      const settle = past > 0 ? 170 * damped(past) : 0;
      if (jagged) {
        if (x - last < STROKE) continue;
        last = x;
        stroke++;
      }
      const wave = (sec < row.end + 0.05 || !settles ? record(sec, x, stroke) : 0) + settle;
      const thick = line === SOLID && sec < row.end + 0.05;
      if (thick && heavy.count === 0) trace.lift();
      (thick ? heavy : trace).add(x, y, wave, sec);
    }
    trace.lift(4);
  });
  return { trace, heavy };
};

export const knock = (trace: Trace, x: number, y: number, sec: number, down: number) => {
  for (const [dx, low, high] of [[0, -190, 420], [11, -110, 330], [-9, -80, 250]] as const) {
    trace.add(x + dx, y + low * down, 1, sec);
    trace.add(x + dx * 0.6, y + ((low + high) / 2) * down, 1, sec);
    trace.add(x + dx * 0.4, y + high * down, 1, sec);
    trace.lift();
  }
};

export const knocks = (score: Score) => {
  const trace = new Trace();
  score.rows.forEach((row, line) => {
    if (row.wait) knock(trace, knockOf(row), baseOf(line) + (line === 6 ? HANG : 0), row.knock, line === 6 ? -1 : 1);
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
