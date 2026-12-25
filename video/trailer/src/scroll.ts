import { engraved, type Mesh, type Prop } from "../../mv/stage/src/figure.ts";
import type { Paper } from "../../mv/stage/src/paper.ts";
import { Stage } from "../../mv/stage/src/stage.ts";
import type { Trace } from "../../mv/stage/src/trace.ts";
import { mix, smooth } from "../../mv/stage/src/track.ts";
import { project, type View } from "../../mv/stage/src/view.ts";
import { gainOf, heft, LAMP, LIGHT, needleSize, ridge, thickness } from "../../mv/src/frame.ts";
import type { Crowd } from "./marks.ts";
import { Outside } from "./outside.ts";
import { damped } from "./records.ts";
import { MARGIN, SIZE } from "./sheet.ts";
import { REACH, type Layout, type Shot } from "./shots.ts";

type Piece = { first: number; last: number; from: number; to: number };
export type Table = { trace: Trace; points: WebGLTexture; pieces: () => Piece[] };
export type Look = { now: number; scale: number; far: number; thick: number; above: number; shot: Shot };
export type Pull = { width: number; bold?: number; fade?: number; press?: number; first?: number; last?: number; live?: true; cool?: number };
export type Whip = { sec: number; vel: number };
export type Leaf = {
  wide: number;
  round: number;
  seam: number;
  top: number;
  foot: number;
  shift?: number;
  strokes: Array<{ table: Table; pull: (look: Look) => Pull | undefined }>;
  crowd: Crowd;
  whips: Whip[];
  wave: (sec: number) => number;
  lit?: number[];
  layer?: (now: number) => Paper["layer"];
  glaze?: (now: number, shot: Shot) => Paper["glaze"];
};

type Level = "near" | "far" | "tiny";

const VOID = LAMP[3];
const SWAY = 0.34;
const SIDE = 1.62;
const WRAPS = Math.PI * 2 - SIDE;
const LONG = 700;
const PROBES = 24;
const SPARE = 520;
const FAINT = 0.24;
const WEAK = { loud: 0.16, plain: 0.3 };
const COOLED = 0.2;
const COOLING = Array.from({ length: 18 }, (_, step) => 0.05 + step * 0.02);

const piecesOf = (trace: Trace) => {
  const cells = trace["cells"];
  const pieces: Piece[] = [];
  let open: Piece | undefined;
  for (let index = 0; index < trace.count; index++) {
    const [x, y] = [cells[index * 4]!, cells[index * 4 + 1]!];
    if (y > 1e8) {
      open = undefined;
      continue;
    }
    if (open) Object.assign(open, { last: index, from: Math.min(open.from, x), to: Math.max(open.to, x) });
    if (!open || open.to - open.from > LONG) pieces.push((open = { first: index, last: index, from: x, to: x }));
  }
  return pieces;
};

const runsOf = (pieces: Piece[], from: number, to: number, first: number, last: number) => {
  const runs: Array<[number, number]> = [];
  for (const piece of pieces) {
    if (piece.first >= last) break;
    if (piece.last <= first || piece.to < from || piece.from > to) continue;
    const run = runs.at(-1);
    if (run && piece.first - run[1] < 6) run[1] = Math.min(last, piece.last);
    else runs.push([Math.max(first, piece.first), Math.min(last, piece.last)]);
  }
  return runs;
};

const shownIn = (view: View, [left, right]: readonly [number, number], ys: number[]): [number, number] => {
  const middle = view.at[0] - view.turn * view.drum;
  const side = view.drum * SIDE;
  const step = side / PROBES;
  const spare = SPARE * view.zoom;
  let [from, to] = [Infinity, -Infinity];
  for (let probe = -PROBES; probe <= PROBES; probe++) {
    const x = middle + probe * step;
    const shown = ys.some((y) => {
      const across = project(view, x, y)[0];
      return across > left - spare && across < right + spare;
    });
    if (shown) [from, to] = [Math.min(from, x - step), Math.max(to, x + step)];
  }
  return [Math.max(from, middle - side), Math.min(to, middle + side)];
};

const upper = (sorted: number[], value: number) => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid]! <= value + 1e-6) low = mid + 1;
    else high = mid;
  }
  return low;
};

export const cooled = (scale: number) => mix(1, COOLED, smooth(1.2, 2, scale));

export class Bench {
  readonly stage: Stage;
  readonly outside: Outside;
  private readonly meshes = new Map<string, Mesh>();

  constructor(canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas);
    this.outside = new Outside(this.stage.gl);
  }

  table(trace: Trace): Table {
    let pieces: Piece[] | undefined;
    return { trace, points: trace.table(this.stage.gl), pieces: () => (pieces ??= piecesOf(trace)) };
  }

  mesh(level: Level, prop?: Prop) {
    const key = level + ":" + (prop ?? "");
    const known = this.meshes.get(key);
    if (known) return known;
    const made = engraved(level === "near" ? 5 : level === "far" ? 2 : 0, { ...(prop ? { prop } : {}), ...(level === "tiny" ? { fine: 0.4 } : {}) });
    this.meshes.set(key, made);
    return made;
  }
}

export class Scroll {
  private readonly poses: WebGLTexture;
  private leaning: { lean: number; poses: WebGLTexture } | undefined;

  constructor(
    readonly bench: Bench,
    readonly leaf: Leaf,
  ) {
    this.poses = leaf.crowd.cast.table(bench.stage.gl);
  }

  drop() {
    const { gl } = this.bench.stage;
    for (const { table } of this.leaf.strokes) gl.deleteTexture(table.points);
    gl.deleteTexture(this.poses);
    if (this.leaning) gl.deleteTexture(this.leaning.poses);
  }

  private posesAt(lean: number) {
    const { gl } = this.bench.stage;
    if (this.leaning?.lean === lean) return this.leaning.poses;
    if (this.leaning) gl.deleteTexture(this.leaning.poses);
    this.leaning = lean ? { lean, poses: this.leaf.crowd.swayed(lean).table(gl) } : undefined;
    return this.leaning?.poses ?? this.poses;
  }

  render(now: number, layout: Layout, shot: Shot, extra?: (view: View) => void) {
    this.mark(now, layout, shot, extra);
    this.finish(now, layout, shot);
  }

  private viewOf(shot: Shot): View {
    return { tip: shot.tip, at: shot.at, zoom: shot.zoom, drum: shot.drum, turn: shot.turn, lean: shot.lean, reach: shot.drum ? shot.drum * REACH : 1e6 };
  }

  private strips({ w, h }: Layout, shot: Shot, draw: (view: View, edges: readonly [number, number]) => void) {
    const { gl } = this.bench.stage;
    const { round, seam } = this.leaf;
    const view = this.viewOf(shot);
    const edges = [0, 1].map((turn) => (shot.flat ? turn * w : seamAt(view, turn * round - seam / 2, w)));
    const cuts = [0, edges[0]!, edges[1]!, w];
    gl.enable(gl.SCISSOR_TEST);
    [-1, 0, 1].forEach((turn, index) => {
      const long = cuts[index + 1]! - cuts[index]!;
      if (long <= 0) return;
      gl.scissor(cuts[index]!, 0, long, h);
      draw({ ...view, at: [view.at[0] - turn * round, view.at[1]] }, [cuts[index]!, cuts[index + 1]!]);
    });
    gl.disable(gl.SCISSOR_TEST);
  }

  mark(now: number, layout: Layout, shot: Shot, extra?: (view: View) => void) {
    const { stage } = this.bench;
    stage.resize(layout.w, layout.h);
    const view = this.viewOf(shot);
    stage.begin();
    this.strips(layout, shot, (on, edges) => {
      this.marks(now, layout, on, shot, edges);
      extra?.(view);
    });
  }

  finish(now: number, layout: Layout, shot: Shot) {
    const { stage, outside } = this.bench;
    const { leaf } = this;
    const { wide, top, foot } = { ...leaf, ...shot.sheet };
    const scale = shot.zoom / layout.unit;
    const { shift = 0 } = leaf;
    const layer = shot.endless ? undefined : leaf.layer?.(now);
    const glaze = leaf.glaze?.(now, shot);
    const paper: Paper = {
      bottom: shot.endless ? -1e6 : foot + shift,
      top: shot.endless ? 1e6 : top + shift,
      soft: 34,
      sides: [0, wide],
      ash: 0,
      gain: shot.flat ? mix(gainOf(scale), 0.34, smooth(0.35, 0.14, scale)) : Math.max(0.56, gainOf(scale)),
      lamp: LAMP,
      needle: this.needle(now, layout, scale, shot),
      ...(layer ? { layer } : {}),
      ...(glaze ? { glaze } : {}),
    };
    this.strips(layout, shot, (on) => stage.finish({ ...on, at: [on.at[0], on.at[1] + shift] }, paper));
    if (!shot.endless) outside.void(this.viewOf(shot), stage.size, VOID, { left: -MARGIN, right: wide + MARGIN, top: top + MARGIN, foot: foot - MARGIN });
    if (shot.over) outside.turn(stage.size);
  }

  private whip(now: number) {
    const { whips } = this.leaf;
    let low = 0;
    let high = whips.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (whips[mid]!.sec <= now) low = mid + 1;
      else high = mid;
    }
    const hit = whips[low - 1];
    const since = hit ? now - hit.sec : 1;
    return hit && since < 0.5 ? hit.vel * Math.exp(-since * 15) * Math.sin(since * Math.PI * 2 * 15) : 0;
  }

  flexAt(now: number): [number, number] {
    const whip = this.whip(now);
    const level = this.leaf.wave(now);
    return [level * 6 + whip * 26, level * 10 + whip * 34];
  }

  private needle(now: number, layout: Layout, scale: number, shot: Shot): Paper["needle"] {
    const { lift = 0, show = 1, flex = [0, 0] } = shot.pen ?? {};
    const own = this.flexAt(now);
    return { angle: 0.13 + this.whip(now) * 0.006, scale: needleSize({ ...layout, tip: shot.tip }, scale), lift, show, flex: [own[0] + flex[0], own[1] + flex[1]] };
  }

  private marks(now: number, layout: Layout, view: View, shot: Shot, edges: readonly [number, number]) {
    const { stage } = this.bench;
    const { crowd, strokes, lit } = this.leaf;
    const shaken = shot.sway === undefined ? 0 : damped(shot.sway);
    const poses = this.posesAt(SWAY * shaken);
    const struck = shot.sway === undefined ? 1 : 1 + 0.9 * Math.exp(-shot.sway * 9);
    const scale = shot.zoom / layout.unit;
    const thick = thickness(scale);
    const shared = { view, size: stage.size, now, grain: stage.grain.texture };
    const far = shot.flat ? 0 : smooth(0.62, 0.36, scale);
    const look: Look = { now, scale, far, thick, above: (layout.h - shot.tip[1]) / shot.zoom, shot };
    const side = shot.flat ? layout.w / shot.zoom + 400 : shot.drum * SIDE;
    const middle = shot.flat ? view.at[0] + (layout.w / 2 - shot.tip[0]) / shot.zoom : view.at[0] - shot.turn * shot.drum;
    const wraps = !shot.flat && this.leaf.round > shot.drum * WRAPS;
    for (const { table, pull } of strokes) {
      const wanted = pull(look);
      if (!wanted) continue;
      const { trace, points, pieces } = table;
      const { width, bold = 0, fade = 1, press = 0.2, live, cool = 1, first = 0, last = live ? Math.min(trace.count, trace.upTo(now) + 1) : trace.count } = wanted;
      const line = { ...ridge(scale, width * struck, shot.flat ? 0 : bold, fade), swing: 1 + 1.8 * shaken, press };
      const runs = wraps ? runsOf(pieces(), middle - side, middle + side, first, last) : [[first, last] as const];
      const ages = cool < 1 ? [last, ...COOLING.map((age) => trace.upTo(now - age)), 0] : [last, 0];
      ages.slice(1).forEach((start, step) => {
        const shade = cool ** (step / Math.max(1, ages.length - 2));
        for (const [from, to] of runs) stage.trace.draw({ ...shared, points, first: Math.max(from, start), last: Math.min(to, ages[step]!), line: { ...line, shade }, flat: shade < 1, soft: live ? 90 : 0, liveSince: live ? now - 0.6 : 1e9 });
      });
    }
    const tall = SIZE * 1.75 * shot.zoom;
    const level: Level = tall > 300 ? "near" : tall > 92 ? "far" : "tiny";
    const slack = shot.drum ? shot.drum * 0.12 : 0;
    const up = (layout.h - shot.tip[1]) / shot.zoom + 200 + slack;
    const down = shot.tip[1] / shot.zoom + 200 + slack;
    const [from, to] = shot.flat ? [middle - side, middle + side] : shownIn(view, edges, [view.at[1] - down, view.at[1], view.at[1] + up]);
    const close = shot.flat ? 0 : smooth(1.3, 1.9, scale);
    const faint = mix(1, FAINT, close);
    const weigh = () => {
      const weights = shot.flat || loud ? new Float32Array(which.length).fill(1) : heft(crowd.cast, which, now, scale, { most: 0.024 });
      if (faint === 1) return weights;
      return weights.map((weight, index) => {
        const place = which[index]!;
        const strike = crowd.cast.strikes[place]!;
        const run = lit ?? crowd.cast.run(crowd.cast.groups[place]!);
        const after = upper(run, strike);
        const next = run[after] ?? Infinity;
        if (lit && Math.abs((lit[after - 1] ?? -1) - strike) > 1e-4) return weight * mix(1, loud ? WEAK.loud : WEAK.plain, close);
        const rest = mix(1, faint, 0.4 * smooth(0.08, 0.3, now - crowd.cast.births[place]!));
        return weight * mix(rest, faint, smooth(0, 0.1, now - next));
      });
    };
    let prop: Prop | undefined;
    let loud = false;
    let which: number[] = [];
    const flush = () => {
      if (which.length) stage.cast.draw({ ...shared, poses, mesh: this.bench.mesh(level, prop), which, heft: weigh(), ink: { width: struck * thick * (level === "near" ? 1 : (level === "tiny" ? 1.45 : mix(1.2, 1.32, far)) * (loud ? 0.7 : 1)), veil: 0.9, press: 0.4 }, light: LIGHT });
      which = [];
    };
    for (let index = 0; index < crowd.cast.count; index++) {
      if (crowd.cast.births[index]! > now) continue;
      const mark = crowd.marks[index]!;
      if (level === "tiny" && mark.trail) continue;
      const dy = crowd.cast.ys[index]! - view.at[1];
      if (dy - SIZE * 2 > up || dy + SIZE * 2.4 < -down) continue;
      if (crowd.cast.xs[index]! < from || crowd.cast.xs[index]! > to) continue;
      if (which.length && (mark.prop !== prop || mark.loud !== loud)) flush();
      prop = mark.prop;
      loud = mark.loud;
      which.push(index);
    }
    flush();
  }
}

const seamAt = (view: View, x: number, w: number) => {
  const angle = (x - view.at[0]) / view.drum + view.turn;
  const most = Math.acos(view.drum / view.reach);
  if (angle <= -most) return 0;
  if (angle >= most) return w;
  return Math.round(Math.max(0, Math.min(w, project(view, x, view.at[1])[0])));
};
