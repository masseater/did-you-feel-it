import type { Cast } from "../../stage/src/cast.ts";
import { engraved, Sketch, type Mesh } from "../../stage/src/figure.ts";
import { PEOPLE, posed, type Name, type Person } from "../../stage/src/people.ts";
import type { Moves, Pose } from "../../stage/src/pose.ts";
import { Trace } from "../../stage/src/trace.ts";
import type { Track } from "../../stage/src/track.ts";
import { project, type View } from "../../stage/src/view.ts";
import { heft, seen, SIZE, type Layout } from "../frame.ts";
import type { Hit } from "../song.ts";

export const AHEAD = 0.42;

const BOW: Partial<Record<Name, number>> = { stroller: -0.42, strider: -0.18, commuter: -0.17, child: -0.32, limper: -0.15, runner: -0.16, marcher: -0.08, elder: 0.36, stooped: 0.2 };

export const poseOf = (moves: Moves, name: Name, place: number, options: { lift?: number } = {}): Pose => {
  const person: Person = PEOPLE[name];
  return posed(moves, name, place, { head: person.head + (BOW[name] ?? 0) + (options.lift ?? 0) });
};

export const meshOf = (name: Name, inner: number, options: { fine?: number; arms?: boolean; neck?: [number, number] } = {}): Mesh => {
  const person: Person = PEOPLE[name];
  return engraved(inner, { prop: person.prop, ...options });
};

export const sock = (side: "Left" | "Right"): Mesh => {
  const sketch = new Sketch();
  for (const [offset, bulge] of [[-0.036, -0.9], [-0.004, 0], [0.034, 0.9]] as const)
    sketch.strand({ joints: [`${side}UpLeg`, `${side}Leg`, `${side}Foot`] }, () => offset, { from: 1.9, to: offset > 0 ? 2.02 : 2.1, steps: 4, width: offset === -0.004 ? 0.6 : 0.95, lead: 1, bulge });
  return sketch.mesh();
};

export const passed = (secs: ArrayLike<number>, now: number) => {
  let low = 0;
  let high = secs.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (secs[mid]! <= now) low = mid + 1;
    else high = mid;
  }
  return low;
};

export const tones = (notes: Hit[]) =>
  notes.flatMap((note) => {
    let hz = 440 * 2 ** ((note.midi - 69) / 12);
    while (hz > 32) hz /= 2;
    return Array.from({ length: Math.ceil(note.long * hz - 0.15) }, (_, index) => ({ sec: note.sec + index / hz, gap: 1 / hz }));
  });

export const shiver = (hits: Hit[], options: { hz: number; last: number }) => {
  const { hz, last } = options;
  const secs = hits.map((hit) => hit.sec);
  return (sec: number) => {
    let sum = 0;
    for (let index = passed(secs, sec) - 1; index >= 0; index--) {
      const since = sec - secs[index]!;
      if (since > last * 6) break;
      sum += hits[index]!.vel * Math.exp(-since / last) * Math.sin(since * Math.PI * 2 * hz);
    }
    return sum;
  };
};

export const wobble = (since: number, far: number) => (since < 0 ? 0 : far * Math.sin(since * Math.PI * 2 * 5.8) * 0.5 ** (since * 5.8));

export const recorded = (track: Track, wave: (sec: number) => number, options: { every?: number; drift?: (sec: number) => number } = {}) => {
  const { every = 2, drift = () => 0 } = options;
  const trace = new Trace();
  for (let index = 0; index < track.count; index += every) {
    const sec = track.from + index / track.rate;
    trace.add(track.xs[index]! + drift(sec), 0, wave(sec), sec);
  }
  return trace;
};

export const ruled = (length: number, step = 40) => {
  const trace = new Trace();
  for (let x = 0; x <= length; x += step) trace.add(x, 0, 0, -1e6);
  return trace;
};

export const shifted = (view: View, x: number, y: number): View => ({ ...view, at: [view.at[0] - x, view.at[1] - y] });

export const framed = (cast: Cast, now: number, view: View, layout: Layout, options: { from?: number; since?: number; tall?: number; wide?: number } = {}) => {
  const { from, since, tall, wide = 1 } = options;
  const edge = SIZE * wide * 1.3 * view.zoom;
  return seen(cast, now, view, layout, { from, since, tall }).filter((index) => {
    const [x, , facing] = project(view, cast.xs[index]!, cast.ys[index]!);
    return x > -edge && x < layout.w + edge && (view.drum <= 0 || facing > 0.07);
  });
};

export type Look = { bold: number; thin: number; body: number; fade: number; hold?: number };
export type Mark = { bold: number; thin: number; until: number; fade: number };

export const press = (cast: Cast, options: { pose: Pose; x: number; y?: number; size: number; flip?: number; birth: number; look: Look; until?: number; strike?: number; marks?: Mark[] }) => {
  const { pose, x, y = 0, size, flip = 1, birth, look, until = birth + (look.hold ?? 0.03), strike, marks } = options;
  const { bold, thin, body, fade } = look;
  marks?.push({ bold, thin, until, fade });
  return cast.expose({ pose, x, y, size: SIZE * size, flip, birth, until, strike, bold, thin, body, fade });
};

export const weigh = (cast: Cast, marks: Mark[], which: number[], now: number, zoom: number, options: { flash: number; fresh: number[] }) =>
  heft(cast, which, now, zoom, { base: 1, fresh: options.fresh }).map((want, index) => {
    const { bold, thin, until, fade } = marks[which[index]!]!;
    return Math.max(1 + options.flash, want / (thin + (bold - thin) * (now < until ? 1 : Math.exp((until - now) / fade))));
  });
