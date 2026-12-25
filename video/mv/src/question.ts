import type { Trace } from "../stage/src/trace.ts";
import { smooth, type Track, type Writing } from "../stage/src/track.ts";
import { write, type Script } from "../stage/src/hand.ts";
import type { Song } from "./song.ts";

export type Question = {
  from: number;
  to: number;
  script: Script;
  writing: Writing;
  settle: (sec: number) => number;
  lifted: (sec: number) => boolean;
  dots: (trace: Trace, track: Track, slope?: number) => void;
};

export const question = ({ from, to, words, scale, seed = 11, swing = 44 }: { from: number; to: number; words?: number[]; scale: number; seed?: number; swing?: number }): Question => {
  const script = write("Did you feel", { seed });
  const starts = [0, ...script.words.slice(1).map((word) => word.from), 1];
  const run = (to - from) * 0.07;
  const clock = words ? [from, ...words, to - run] : undefined;
  const when = (u: number) => {
    if (!clock) return from + u * (to - run - from);
    const index = Math.max(0, Math.min(starts.length - 2, starts.findLastIndex((start) => start <= u)));
    const part = (u - starts[index]!) / (starts[index + 1]! - starts[index]!);
    return clock[index]! + part * (clock[index + 1]! - clock[index]!);
  };
  const path = script.path.map(({ x, y, u }) => ({ x, y, u: (when(u) - from) / (to - from) }));
  const last = path.at(-1)!;
  for (let step = 1; step <= 6; step++) path.push({ x: last.x + 0.16 * step, y: last.y * (1 - step / 6), u: last.u + ((1 - last.u) * step) / 6 });
  const gaps = script.path.filter((dot) => dot.up).map((dot) => when(dot.u));
  return {
    from,
    to,
    script,
    writing: { from, to, path, scale },
    settle: (sec) => (sec < to ? 0 : swing * Math.sin((sec - to) * Math.PI * 2 * 5.8) * 0.5 ** ((sec - to) * 5.8)),
    lifted: (sec) => sec >= from && sec < to && gaps.some((at) => Math.abs(at - sec) < 0.0016),
    dots: (trace, track, slope = 0) => {
      const base = track.x(from);
      for (const extra of script.extras) {
        for (const [x, y] of extra.points) trace.add(base + x * scale, -slope * (base + x * scale) + y * scale, 1, when(extra.u));
        trace.lift();
      }
    },
  };
};

export const STRIDE = 7.83;
export const DIP = 65;
export const EASE = 0.052;
const ADVANCE = 1264.7;

export type Hush = { halt: number; knock: number; asked: Question; speed: (sec: number) => number; rise: (sec: number) => number };

export const hushed = (song: Song, options: { from: number; to: number; pace: number; scale: number; swing?: number }): Hush => {
  const { from, to, pace, scale, swing = 40 } = options;
  const hit = song.hits("knock", { from, to })[0]!;
  const knock = hit.sec;
  const halt = song.at(hit.bar);
  const words = song.hits("question", { from: halt, to }).map((one) => one.sec);
  const asked = question({ from: words[0]!, to: words[3]!, words: [words[1]!, words[2]!], scale, swing });
  const spoken = asked.writing.path.at(-1)!.x + STRIDE * (to - words[3]!);
  const whip = (ADVANCE - scale * spoken) / (words[0]! - knock - 0.02);
  const jolt = (sec: number) => (sec < halt || sec > knock ? 0 : 34 * Math.sin((sec - halt) * Math.PI * 2 * 5.8) * 0.5 ** ((sec - halt) * 5.8));
  const dip = (sec: number) => DIP * smooth(to - 0.2, to - 0.05, sec) * (1 - smooth(to, to + EASE, sec));
  return {
    halt,
    knock,
    asked,
    speed: (sec) => (sec < halt ? pace : sec < knock + 0.02 ? 0 : sec < words[0]! ? whip : sec < to ? scale * STRIDE : pace),
    rise: (sec) => asked.settle(sec) + jolt(sec) - dip(sec),
  };
};
