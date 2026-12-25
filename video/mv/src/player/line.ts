import type { Trace } from "../../stage/src/trace.ts";
import type { Song } from "../song.ts";

export type Span = { x: number; y: number; wide: number; high: number };
export type Birth = (x: number) => number;

const always: Birth = () => -1e6;

const wobble = (index: number) => {
  const value = Math.sin(index * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
};

const loudness = (song: Song, from: number, to: number) => {
  const cells = song.overview.length / song.seconds;
  const first = Math.max(0, Math.floor(from * cells));
  const last = Math.max(first + 1, Math.min(song.overview.length, Math.round(to * cells)));
  let sum = 0;
  for (let cell = first; cell < last; cell++) sum += song.overview[cell] ?? 0;
  return sum / (last - first) / 255;
};

export const songLine = (trace: Trace, song: Song, { x, y, wide, high }: Span, pitch: number, birth: Birth = always) => {
  const turns = Math.max(12, Math.round(wide / pitch));
  const steps = Math.max(4, Math.round(pitch / 1.6));
  let before = 0;
  let from = 0;
  for (let turn = 0; turn < turns; turn++) {
    const to = turn === turns - 1 ? 1 : (turn + 1 + (wobble(turn + 7) - 0.5) * 0.5) / turns;
    const loud = loudness(song, from * song.seconds, to * song.seconds);
    const tall = turn === turns - 1 ? 0 : (turn % 2 ? -1 : 1) * loud ** 1.2 * (0.62 + 0.62 * wobble(turn)) * high;
    for (let step = 0; step < steps; step++) {
      const place = from + ((to - from) * step) / steps;
      trace.add(x + place * wide, y, before + ((tall - before) * (1 - Math.cos((step / steps) * Math.PI))) / 2, birth(x + place * wide));
    }
    before = tall;
    from = to;
  }
  trace.add(x + wide, y, 0, birth(x + wide));
  trace.lift();
};

export const straight = (trace: Trace, from: number, to: number, y: number, birth: Birth = always) => {
  const steps = Math.max(1, Math.round((to - from) / 14));
  for (let step = 0; step <= steps; step++) {
    const x = from + ((to - from) * step) / steps;
    trace.add(x, y + (step % steps ? (wobble(step + Math.round(from)) - 0.5) * 0.9 : 0), 1, birth(x));
  }
  trace.lift();
};

export const goMark = (trace: Trace, { x, y, wide, high }: Span, strokes = 9, birth: Birth = always) => {
  for (let stroke = 0; stroke < strokes; stroke++) {
    const place = stroke / (strokes - 0.35);
    const half = (1 - place) * high * 0.5 * (1 + (wobble(stroke + 3) - 0.5) * 0.07);
    const down = stroke % 2 === 0 ? 1 : -1;
    const at = x + place * wide;
    for (const end of [down, -down]) trace.add(at + (wobble(stroke * 2 + end) - 0.5) * 0.016 * high, y, end * half, birth(at));
  }
  trace.lift();
};

export const holdMark = (trace: Trace, { x, y, wide, high }: Span, birth: Birth = always) => {
  for (const side of [0.2, 0.8]) {
    for (let pass = 0; pass < 3; pass++) {
      const at = x + side * wide + (pass - 1) * wide * 0.11;
      const top = 0.5 - wobble(pass + side * 9) * 0.05;
      const foot = 0.5 - wobble(pass + side * 5) * 0.05;
      const down = pass % 2 ? -1 : 1;
      trace.add(at + 0.01 * high, y + down * high * top, 1, birth(at));
      trace.add(at - 0.01 * high, y - down * high * foot, 1, birth(at));
    }
    trace.lift();
  }
};

export const ring = (trace: Trace, { x, y, wide, high }: Span, seed = 1, birth: Birth = always) => {
  const steps = 64;
  const over = 1.09;
  for (let step = 0; step <= steps; step++) {
    const angle = 2.1 - (step / steps) * Math.PI * 2 * over;
    const swell = 1 + 0.035 * Math.sin(angle * 2 + seed) + (step / steps - 0.5) * 0.07;
    trace.add(x + (Math.cos(angle) * wide * swell) / 2, y + (Math.sin(angle) * high * swell) / 2, 1, birth(x));
  }
  trace.lift();
};
