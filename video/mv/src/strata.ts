import { Cast } from "../stage/src/cast.ts";
import { engraved, type Mesh, type Prop } from "../stage/src/figure.ts";
import { PEOPLE, posed, strideOf, type Name, type Person } from "../stage/src/people.ts";
import { clipOf } from "../stage/src/pose.ts";
import { Trace } from "../stage/src/trace.ts";
import { mix, smooth, type Track } from "../stage/src/track.ts";
import { SIZE, type Kit, type Layout } from "./frame.ts";
import type { View } from "../stage/src/view.ts";

export const PITCH = 760;

export type Fold = { around: number; shift: number; slope: number; x: (x: number) => number; row: (x: number) => number; y: (x: number) => number };

export const foldOf = (around: number, end: number, margin: number): Fold => {
  const shift = end - (around - margin) - Math.ceil((end - (around - margin)) / around) * around;
  const slope = PITCH / around;
  return {
    around,
    shift,
    slope,
    x: (x) => x - shift - Math.floor((x - shift) / around) * around,
    row: (x) => Math.floor((x - shift) / around),
    y: (x) => -slope * (x - shift),
  };
};

const WALKERS: Name[] = ["stroller", "commuter", "elder", "porter", "child", "strider", "limper", "marcher", "stooped", "walker"];
const LIVES: Name[] = ["chopper", "sweeper", "dancer", "digger", "sheltered", "washer", "parent", "raker", "painter", "caller", "cleaner", "partner", "runner", "listener", "waiter", "walker"];
const RESTS: Array<[Name, number]> = [["rester", 2], ["sitter", 1], ["drinker", 0.4], ["sleeper", 3.5], ["sleeper", 6], ["waker", 0.5]];
const SMALL: Partial<Record<Name, number>> = { child: 0.62 };

export const strata = ({ song, moves }: Kit, fold: Fold, pace: number, until: number) => {
  const line = new Trace();
  const cast = new Cast();
  const props: Array<Prop | undefined> = [];
  const notes = [...song.hits("lead", { from: song.at(36), to: song.at(52) }), ...song.hits("bass", { from: song.at(36), to: song.at(52), tag: "answer" })].sort((a, b) => a.sec - b.sec);
  const level = (sec: number) => {
    if (sec < song.at(36) || sec >= song.at(52)) return 0;
    const index = notes.findLastIndex((hit) => hit.sec <= sec);
    if (index < 0) return 0;
    const high = (midi: number) => (midi >= 60 ? midi - 71 : midi === 47 ? 8 : midi - 35) * 12;
    return mix(index ? high(notes[index - 1]!.midi) : 0, high(notes[index]!.midi), smooth(0, 0.06, sec - notes[index]!.sec));
  };
  let last = fold.row(0);
  const every = 1 / 200;
  for (let sec = 0; sec < until; sec += every) {
    const x = sec * pace;
    if (fold.row(x) !== last) {
      line.lift(4);
      last = fold.row(x);
    }
    const real = sec > song.at(92) && sec < song.at(107);
    line.add(fold.x(x), fold.y(x) + level(sec), real ? song.tremor(sec) * 3.4 : song.wave(sec) * (sec > song.at(108) && sec < song.at(108) + 0.5 ? 3.5 : 1), sec);
  }

  const expose = (name: Name, sec: number, place: number, strong: boolean, thin: number) => {
    const size = SIZE * (SMALL[name] ?? 1);
    const x = sec * pace - 0.42 * SIZE;
    cast.expose({ pose: posed(moves, name, place), x: fold.x(x), y: fold.y(x) + level(sec), size, birth: sec, until: sec + 0.02, bold: strong ? 4.2 : 2.6, thin: strong ? thin * 1.5 : thin, body: strong ? 0.9 : 0.55, fade: 0.2 });
    props.push((PEOPLE[name] as Person).prop);
  };
  const beats = (from: number, to: number, gap: number) => {
    const all = (["kick", "snare", "lead", "screams", "ravel", "buried"] as const).flatMap((part) => song.hits(part, { from: song.at(from), to: song.at(to) }).map((hit) => ({ sec: hit.sec, strong: part === "snare" })));
    all.sort((a, b) => a.sec - b.sec);
    let before = -1;
    return all.filter((hit) => {
      if (hit.sec - before < (hit.strong ? gap * 0.5 : gap)) return false;
      before = hit.sec;
      return true;
    });
  };
  const travel = (name: Name) => (strideOf(moves, name) * SIZE * (SMALL[name] ?? 1)) / pace;
  const busy = (bar: number) => (bar >= 26 && bar < 35) || (bar >= 36 && bar < 52 && bar % 2 === 1) || (bar >= 108 && bar < 122 && bar % 2 === 1) || (bar >= 146 && bar < 150);
  for (let bar = 4; song.at(bar) < until - 0.01; bar++) {
    if (bar === 35 || (bar >= 92 && bar < 108)) continue;
    if (bar >= 68 && bar < 92) {
      const [name, start] = RESTS[Math.floor((bar - 68) / 4)]!;
      if (bar % 4 === 3) continue;
      const length = clipOf(moves, PEOPLE[name].clip).count / clipOf(moves, PEOPLE[name].clip).rate;
      for (let beat = 0; beat < 3; beat++) expose(name, song.at(bar, beat * 5.3), Math.min(length - 0.1, start + (bar % 4) * 0.9 + beat * 0.3), beat === 0, 1.3);
      continue;
    }
    const name: Name = bar >= 52 && bar < 68 ? LIVES[bar - 52]! : bar >= 124 && bar < 156 ? WALKERS[(bar * 7) % 10]! : bar >= 116 && bar < 120 && bar % 2 ? "child" : "walker";
    const clip = clipOf(moves, PEOPLE[name].clip);
    const cycle = clip.stride > 0 ? travel(name) : clip.count / clip.rate;
    for (const hit of beats(bar, bar + 1, busy(bar) ? 0.05 : 0.15)) if (hit.sec < until) expose(name, hit.sec, hit.sec / cycle + 0.1, hit.strong, (busy(bar) ? 1 : 1.5) * (bar >= 108 ? 1.3 : 1));
  }
  return { line, cast, props };
};

export type Lod = { near: Mesh; far: Mesh; tiny: Mesh };

export const lods = (props: Array<Prop | undefined>) => {
  const found = new Map<Prop | undefined, Lod>();
  for (const prop of new Set(props)) {
    const options = prop ? { prop } : {};
    found.set(prop, { near: engraved(5, options), far: engraved(2, options), tiny: engraved(0, { ...options, fine: 0.4 }) });
  }
  return found;
};

export const between = (a: View, b: View, zoom: number): View => {
  if (Math.abs(a.zoom - b.zoom) < 1e-6) return a;
  const pin = [0, 1].map((axis) => (b.tip[axis]! - b.at[axis]! * b.zoom - (a.tip[axis]! - a.at[axis]! * a.zoom)) / (a.zoom - b.zoom)) as [number, number];
  return { ...a, tip: [a.tip[0] + (pin[0] - a.at[0]) * a.zoom, a.tip[1] + (pin[1] - a.at[1]) * a.zoom], at: pin, zoom };
};

export const inside = (cast: Cast, now: number, view: View, layout: Layout): number[] => {
  const which: number[] = [];
  const left = view.at[0] - view.tip[0] / view.zoom - SIZE;
  const right = view.at[0] + (layout.w - view.tip[0]) / view.zoom + SIZE;
  const low = view.at[1] - view.tip[1] / view.zoom - SIZE * 1.9;
  const high = view.at[1] + (layout.h - view.tip[1]) / view.zoom + SIZE * 0.2;
  for (let index = 0; index < cast.count; index++) {
    if (cast.births[index]! > now) continue;
    const x = cast.xs[index]!;
    const y = cast.ys[index]!;
    if (x > left && x < right && y > low && y < high) which.push(index);
  }
  return which;
};
