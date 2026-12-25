import { engraved, type Mesh, type Prop } from "../../mv/stage/src/figure.ts";
import { readMoves } from "../../mv/stage/src/pose.ts";
import type { Paper } from "../../mv/stage/src/paper.ts";
import { Stage } from "../../mv/stage/src/stage.ts";
import type { Trace } from "../../mv/stage/src/trace.ts";
import { mix, smooth } from "../../mv/stage/src/track.ts";
import { project, type View } from "../../mv/stage/src/view.ts";
import { gainOf, heft, LAMP, LIGHT, needleSize, ridge, thickness } from "../../mv/src/frame.ts";
import { Closing } from "./closing.ts";
import { crowdOf, groundLine, knocks, notes, signature, titles } from "./marks.ts";
import { Outside } from "./outside.ts";
import { damped, riseOf, WIPED } from "./records.ts";
import { Score } from "./score.ts";
import { baseOf, DROP, FOOT, Path, PITCH, ROUND, SEAM, SIZE, TOP, TOUCH, WIDE } from "./sheet.ts";
import { Camera, layoutOf, REACH, type Layout, type Shot } from "./shots.ts";

type Table = { trace: Trace; points: WebGLTexture };
type Pull = { width: number; bold?: number; fade?: number; press?: number; last?: number; soft?: number; since?: number };

const VOID = LAMP[3];
const GLAZE = 0.55;
const LAP = 1e6;
const WIPE = { below: 74, long: 0.12 };
const SWAY = 0.34;

export class Film {
  readonly score: Score;
  readonly path: Path;
  readonly stage: Stage;
  readonly closing: Closing;
  readonly camera: Camera;
  private readonly outside: Outside;
  private readonly crowd: ReturnType<typeof crowdOf>;
  private readonly poses: WebGLTexture;
  private leaning: { lean: number; poses: WebGLTexture } | undefined;
  private readonly tables: Record<"ground" | "heavy" | "title" | "note" | "knock" | "ink" | "sign", Table>;
  private readonly meshes = new Map<string, Mesh>();
  private readonly whips: Array<{ sec: number; vel: number }>;

  constructor(canvas: HTMLCanvasElement, data: ArrayBuffer, clips: ArrayBuffer) {
    this.score = new Score(data);
    this.path = new Path(this.score, riseOf(this.score));
    this.closing = new Closing(this.score);
    this.camera = new Camera(this.score, this.path, this.closing);
    this.stage = new Stage(canvas);
    const { gl } = this.stage;
    this.outside = new Outside(gl);
    this.crowd = crowdOf(this.score, this.path, readMoves(clips));
    this.poses = this.crowd.cast.table(gl);
    const table = (trace: Trace): Table => ({ trace, points: trace.table(gl) });
    const { trace, heavy } = groundLine(this.score, this.path);
    this.tables = {
      ground: table(trace),
      heavy: table(heavy),
      title: table(titles(this.score)),
      note: table(notes(this.score, this.path)),
      knock: table(knocks(this.score)),
      ink: table(this.closing.ink),
      sign: table(signature(this.closing)),
    };
    this.whips = this.score.rows.flatMap((row) => [{ sec: row.knock, vel: 1.4 }, { sec: row.drop, vel: 1.5 }, ...this.score.hits(row, ["snare"], { from: row.drop, to: row.end + 0.01 })]).sort((a, b) => a.sec - b.sec);
  }

  private mesh(level: "near" | "far" | "tiny", prop?: Prop) {
    const key = level + ":" + (prop ?? "");
    const known = this.meshes.get(key);
    if (known) return known;
    const made = engraved(level === "near" ? 5 : level === "far" ? 2 : 0, { ...(prop ? { prop } : {}), ...(level === "tiny" ? { fine: 0.4 } : {}) });
    this.meshes.set(key, made);
    return made;
  }

  private posesAt(lean: number) {
    const { gl } = this.stage;
    if (this.leaning?.lean === lean) return this.leaning.poses;
    if (this.leaning) gl.deleteTexture(this.leaning.poses);
    this.leaning = lean ? { lean, poses: this.crowd.swayed(lean).table(gl) } : undefined;
    return this.leaning?.poses ?? this.poses;
  }

  private wiped(now: number): Paper["layer"] {
    const since = now - this.score.rows[WIPED]!.drop;
    if (since < 0) return undefined;
    const spread = Math.min(1, since / WIPE.long);
    return { around: LAP, pitch: PITCH, from: LAP + mix(DROP, -900, spread), to: LAP + mix(DROP, WIDE + 1600, spread) };
  }

  draw(now: number, w: number, h: number, lift = 0) {
    const { stage, closing } = this;
    const { gl } = stage;
    if (now >= closing.dark) {
      stage.resize(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const layout = layoutOf(w, h);
    const shot = this.camera.shot(now, layout);
    this.render(now, layout, lift > 0 ? { ...shot, pen: { ...shot.pen, lift: Math.max(lift, shot.pen?.lift ?? 0) } } : shot);
  }

  render(now: number, layout: Layout, shot: Shot, extra?: (view: View) => void) {
    const { stage, closing, outside } = this;
    const { gl } = stage;
    const { w, h } = layout;
    stage.resize(w, h);
    const view: View = { tip: shot.tip, at: shot.at, zoom: shot.zoom, drum: shot.drum, turn: shot.turn, lean: shot.lean, reach: shot.drum ? shot.drum * REACH : 1e6 };
    const moved = (turn: number): View => ({ ...view, at: [view.at[0] - turn * ROUND, view.at[1]] });
    const edges = [0, 1].map((turn) => (shot.flat ? turn * w : seamAt(view, turn * ROUND - SEAM / 2, w)));
    const strips = [0, edges[0]!, edges[1]!, w].slice(0, 4);
    const copies = [-1, 0, 1].map((turn, index) => ({ turn, from: strips[index]!, long: strips[index + 1]! - strips[index]! })).filter((strip) => strip.long > 0);
    const strip = (draw: (turn: number) => void) => {
      gl.enable(gl.SCISSOR_TEST);
      for (const { turn, from, long } of copies) {
        gl.scissor(from, 0, long, h);
        draw(turn);
      }
      gl.disable(gl.SCISSOR_TEST);
    };
    stage.begin();
    strip((turn) => {
      this.marks(now, layout, moved(turn), shot);
      extra?.(view);
    });
    const scale = shot.zoom / layout.unit;
    const layer = this.wiped(now);
    const shift = 630 - 2 * PITCH - (baseOf(WIPED) - WIPE.below);
    const paper: Paper = {
      bottom: shot.endless ? -1e6 : FOOT + shift,
      top: shot.endless ? 1e6 : TOP + shift,
      soft: 34,
      sides: [0, WIDE],
      ash: 0,
      gain: shot.flat ? mix(gainOf(scale), 0.34, smooth(0.35, 0.14, scale)) : Math.max(0.56, gainOf(scale)),
      lamp: LAMP,
      needle: this.needle(now, layout, scale, shot),
      ...(layer && !shot.endless ? { layer } : {}),
      ...(shot.flat && now > closing.sea ? { glaze: { x: mix(WIDE + 3600, -5200, smooth(closing.sea + 1.5, closing.dark - 0.9, now)), show: GLAZE, far: 1 } } : {}),
    };
    strip((turn) => {
      const on = moved(turn);
      stage.finish({ ...on, at: [on.at[0], on.at[1] + shift] }, paper);
    });
    if (!shot.endless) outside.void(view, stage.size, VOID);
    if (shot.over) outside.turn(stage.size);
  }

  private needle(now: number, layout: Layout, scale: number, shot: Shot): Paper["needle"] {
    let low = 0;
    let high = this.whips.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.whips[mid]!.sec <= now) low = mid + 1;
      else high = mid;
    }
    const hit = this.whips[low - 1];
    const since = hit ? now - hit.sec : 1;
    const whip = hit && since < 0.5 ? hit.vel * Math.exp(-since * 15) * Math.sin(since * Math.PI * 2 * 15) : 0;
    const wave = this.score.wave(now);
    const { lift = smooth(TOUCH, 0, now), show = 1, flex = [0, 0] } = shot.pen ?? {};
    return { angle: 0.13 + whip * 0.006, scale: needleSize({ ...layout, tip: shot.tip }, scale), lift, show, flex: [wave * 6 + whip * 26 + flex[0], wave * 10 + whip * 34 + flex[1]] };
  }

  private marks(now: number, layout: Layout, view: View, shot: Shot) {
    const { stage, tables, crowd, closing } = this;
    const shaken = shot.sway === undefined ? 0 : damped(shot.sway);
    const poses = this.posesAt(SWAY * shaken);
    const struck = shot.sway === undefined ? 1 : 1 + 0.9 * Math.exp(-shot.sway * 9);
    const scale = shot.zoom / layout.unit;
    const thick = thickness(scale);
    const shared = { view, size: stage.size, now, grain: stage.grain.texture };
    const pull = ({ trace, points }: Table, { width, bold = 0, fade = 1, press = 0.2, last = trace.count, soft = 0, since = 1e9 }: Pull) =>
      stage.trace.draw({ ...shared, points, first: 0, last, line: { ...ridge(scale, width * struck, shot.flat ? 0 : bold, fade), swing: 1 + 1.8 * shaken, press, shade: 1 }, soft, liveSince: since });
    const far = shot.flat ? 0 : smooth(0.62, 0.36, scale);
    pull(tables.ground, { width: mix(2.3, 4.2, far), bold: 6 * Math.max(1, scale) ** 0.7, fade: 1.6, press: 0.28, last: Math.min(tables.ground.trace.count, tables.ground.trace.upTo(now) + 1), soft: 90, since: now - 0.6 });
    pull(tables.heavy, { width: 6.5, press: 0.1, last: Math.min(tables.heavy.trace.count, tables.heavy.trace.upTo(now) + 1), soft: 90, since: now - 0.6 });
    pull(tables.title, { width: mix(4.4, 5.2, far), bold: 6.4, fade: 4 });
    pull(tables.note, { width: mix(3.1, 5, far), bold: 5, fade: 3 });
    pull(tables.knock, { width: mix(6, 8, far), bold: 10, fade: 3, press: 0.28 });
    if (now > closing.from - 0.01) pull(tables.ink, { width: 20 / thick });
    if (now > closing.sea) pull(tables.sign, { width: 4.4 });
    const tall = SIZE * 1.75 * shot.zoom;
    const level = tall > 300 ? "near" : tall > 92 ? "far" : "tiny";
    const slack = shot.drum ? shot.drum * 0.12 : 0;
    const up = (layout.h - shot.tip[1]) / shot.zoom + 200 + slack;
    const down = shot.tip[1] / shot.zoom + 200 + slack;
    const side = shot.flat ? layout.w / shot.zoom + 400 : shot.drum * 1.62;
    const middle = shot.flat ? view.at[0] + (layout.w / 2 - shot.tip[0]) / shot.zoom : view.at[0] - shot.turn * shot.drum;
    let prop: Prop | undefined;
    let loud = false;
    let which: number[] = [];
    const flush = () => {
      if (which.length) stage.cast.draw({ ...shared, poses, mesh: this.mesh(level, prop), which, heft: shot.flat || loud ? undefined : heft(crowd.cast, which, now, scale, { most: 0.024 }), ink: { width: struck * thick * (level === "near" ? 1 : (level === "tiny" ? 1.45 : mix(1.2, 1.32, far)) * (loud ? 0.7 : 1)), veil: 0.9, press: 0.4 }, light: LIGHT });
      which = [];
    };
    for (let index = 0; index < crowd.cast.count; index++) {
      if (crowd.cast.births[index]! > now) continue;
      const mark = crowd.marks[index]!;
      if (level === "tiny" && mark.trail) continue;
      const dy = crowd.cast.ys[index]! - view.at[1];
      if (dy - SIZE * 2 > up || dy + SIZE * 2.4 < -down) continue;
      if (Math.abs(crowd.cast.xs[index]! - middle) > side) continue;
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
