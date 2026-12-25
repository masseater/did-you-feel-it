import type { Cast } from "../stage/src/cast.ts";
import { write, type Script } from "../stage/src/hand.ts";
import type { Pose } from "../stage/src/pose.ts";
import { Trace } from "../stage/src/trace.ts";
import type { Track } from "../stage/src/track.ts";
import { SIZE } from "./frame.ts";
import type { Song } from "./song.ts";

export type Stamp = {
  sec: number;
  force: number;
  pose: (sec: number) => Pose;
  spot: (sec: number) => [number, number];
  subs?: number;
  gap?: number;
  keep?: number;
  bold?: number;
  thin?: number;
  body?: number;
  fade?: number;
  shade?: number;
  size?: number;
  flip?: number;
  hold?: number;
  group?: number;
  rest?: number;
};

export const stamp = (cast: Cast, { sec, force, pose, spot, subs = 5, gap = 0.0165, keep = 0.72, bold = 2.7, thin = 1.9, body = 0.8, fade = 0.35, shade = 1, size = SIZE, flip = 1, hold = 0.02, group = 0, rest = 0.28 }: Stamp) => {
  for (let sub = subs - 1; sub >= 0; sub--) {
    const at = sec + sub * gap;
    const [x, y] = spot(at);
    const main = sub === 0;
    const weight = keep ** sub;
    cast.expose({
      pose: pose(at),
      x,
      y,
      size,
      flip,
      birth: at,
      until: at + hold,
      bold: main ? bold : bold * 0.52 * weight,
      thin: main ? thin * (0.62 + force * 0.42) : thin * 0.62 * weight + rest,
      fade,
      body: main ? body : 0,
      shade: main ? shade : shade * (0.5 + 0.5 * weight),
      group,
      strike: sec,
    });
  }
};

export const groundTrace = (track: Track, song: Song, options: { from?: number; to?: number; every?: number; wave?: (sec: number) => number; blips?: boolean; skip?: (sec: number) => boolean } = {}) => {
  const { from = track.from, to = track.to, every = 1, wave = (sec) => song.wave(sec), blips = true, skip } = options;
  const trace = new Trace();
  let open = false;
  for (let index = Math.round((from - track.from) * track.rate); index < Math.min(track.count, (to - track.from) * track.rate); index += every) {
    const sec = track.from + index / track.rate;
    if (skip?.(sec)) {
      if (open) trace.lift();
      open = false;
      continue;
    }
    const since = sec - Math.floor(sec / song.bar + 1e-6) * song.bar;
    const blip = blips && since < 0.024 ? 0.34 * Math.sin((since / 0.024) * Math.PI) : 0;
    trace.add(track.xs[index]!, track.ys[index]!, wave(sec) + blip, sec);
    open = true;
  }
  return trace;
};

export const note = (trace: Trace, script: Script, x: number, y: number, scale: number, birth: (u: number) => number, slope = 0) => {
  const place = (px: number, py: number): [number, number] => [x + px * scale, y + py * scale - slope * px * scale];
  let open = false;
  for (const dot of script.path) {
    if (dot.up) {
      if (open) trace.lift();
      open = false;
      continue;
    }
    trace.add(...place(dot.x, dot.y), 1, birth(dot.u));
    open = true;
  }
  if (open) trace.lift();
  for (const extra of script.extras) {
    for (const [px, py] of extra.points) trace.add(...place(px, py), 1, birth(extra.u));
    trace.lift();
  }
};

export const scribble = (text: string, seed: number) => write(text, { seed });
