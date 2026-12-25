import type { Paper } from "../../stage/src/paper.ts";
import type { Stage } from "../../stage/src/stage.ts";
import { Trace } from "../../stage/src/trace.ts";
import { clamp, glide, mix, smooth } from "../../stage/src/track.ts";
import { flatView, project, type View } from "../../stage/src/view.ts";
import type { Layout } from "../frame.ts";
import type { Song } from "../song.ts";
import { lay, pen, type Text } from "./letter.ts";
import { goMark, ring, songLine, straight, type Span } from "./line.ts";
import { ALBUM, CAUTION, DRAWN, MAKER, MOTION, QUAKES, TITLE } from "./words.ts";

export type Base = { view: View; paper: Paper };
export type Page = "title" | "credits";
export type Spot = "go" | "turn" | "song";
export type Focus = "go" | "turn" | "seek" | undefined;
export type Box = { x: number; y: number; wide: number; high: number };
export type Safe = { left: number; right: number; top: number; bottom: number };

const FRONT = 1.25;
const REACH = 5;
const RADIUS = 2600;
const LEAN = 0.05;
const NEAR = 46;
export const STRIP = 2900;

type Plate = { points: WebGLTexture; count: number };

type Ink = { width: number; now?: number; press?: number; seed?: number; live?: boolean; soft?: number };

type Composed = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  boxes: Record<Page, Record<Spot, Box>>;
  plates: Record<"title" | "credits" | "care" | "words" | "back" | "line" | "song" | "mark" | "goRing" | "turnRing" | "backRing" | "songRing", Plate>;
};

export type Scene = {
  base: Base;
  at: number;
  written: number;
  dive: number;
  lift: number;
  show?: number;
  flex?: [number, number];
  played: boolean;
  alone: boolean;
  near: Record<"go" | "turn", number>;
  focus?: Focus;
};

type Line = { text: string; size: number; before: number };

export class Sheet {
  private made!: Composed;

  constructor(
    private readonly stage: Stage,
    private readonly song: Song,
  ) {}

  get left() {
    return this.made.left;
  }

  compose(layout: Layout, safe: Safe) {
    if (this.made) for (const plate of Object.values(this.made.plates)) this.stage.gl.deleteTexture(plate.points);
    const { tall, unit } = layout;
    const rooms = { left: layout.tip[0] / unit, right: (layout.w - layout.tip[0]) / unit, up: (layout.h - layout.tip[1]) / unit, down: layout.tip[1] / unit };
    const keep = (least: number, inset: number, more: number) => Math.max(least, inset / unit + more);
    const left = -(tall ? rooms.left - keep(74, safe.left, 30) : Math.min(1262, rooms.left - keep(92, safe.left, 40)));
    const right = tall ? rooms.right - keep(70, safe.right, 30) : Math.min(420, rooms.right - keep(80, safe.right, 40));
    const top = tall ? Math.min(rooms.up - keep(90, safe.top, 24), 1230) : Math.min(rooms.up - keep(74, safe.top, 24), 860);
    const bottom = -Math.min(rooms.down - keep(tall ? 70 : 50, safe.bottom, 16), tall ? 470 : 300);
    const size = tall ? 150 : 116;
    const gap = tall ? 60 : 74;
    const mark: Span = { x: -gap - size * 0.86, y: 0, wide: size * 0.86, high: size };
    const pre = tall ? 34 : 52;
    const birth = (x: number) => clamp((x - left) / -left);
    const traces = { title: new Trace(), credits: new Trace(), care: new Trace(), words: new Trace(), back: new Trace(), line: new Trace(), song: new Trace(), mark: new Trace(), goRing: new Trace(), turnRing: new Trace(), backRing: new Trace(), songRing: new Trace() };

    const song: Span = { x: left, y: 0, wide: mark.x - pre - left, high: tall ? 58 : 62 };
    songLine(traces.song, this.song, song, tall ? 9.5 : 7.5, birth);
    for (const below of [30, 36]) straight(traces.songRing, left - 4, left + song.wide + 4, -song.high - below);
    straight(traces.line, mark.x - pre, mark.x, 0, birth);
    straight(traces.line, -gap, 0, 0, birth);
    goMark(traces.mark, mark, 9, birth);
    ring(traces.goRing, { x: mark.x + mark.wide * 0.4, y: 0, wide: size * 1.62, high: size * 1.72 }, 2);

    const rows = tall ? ["Thirty", "a Second"] : [TITLE];
    const plain = rows.map((row, index) => lay(row, 1, Infinity, 4 + index * 9));
    const scale = Math.min(tall ? 98 : 88, (-left - (tall ? 4 : 0)) / Math.max(...plain.map((row) => row.wide)));
    const foot = tall ? 232 : 216;
    rows.forEach((row, index) => pen(traces.title, lay(row, scale, Infinity, 4 + index * 9), left, foot + (rows.length - 1 - index) * scale * 3.02));

    const small = tall ? 28 : 25;
    const low = tall ? -205 : -132;
    const link = (trace: Trace, circle: Trace, word: string): Box => {
      const text = lay(word, small, Infinity, 8);
      pen(trace, text, left, low);
      straight(circle, left - 6, left + text.wide + 10, low - small * 0.62);
      straight(circle, left - 2, left + text.wide + 4, low - small * 0.82);
      return { x: left + text.wide / 2, y: low + small * 0.62, wide: text.wide, high: small * 2.2 };
    };
    const turn = link(traces.words, traces.turnRing, "credits");
    const back = link(traces.back, traces.backRing, "back");
    const care = lay(CAUTION, small, Infinity, 12);
    pen(traces.care, care, (tall ? right : 0) - care.wide, low);

    const column = this.column(tall, right - left);
    const under = tall ? 190 : 118;
    const over = top - (tall ? 90 : 62);
    let share = 1;
    let set = column(share);
    while (set.high > over - under && share > 0.5) set = column((share -= 0.03));
    const start = Math.min(over, under + set.high + Math.max(0, (over - under - set.high) * (tall ? 0.4 : 0.5)));
    for (const { text, y, step } of set.texts) pen(traces.credits, text, left, start - y, { step });

    const go: Box = { x: mark.x + mark.wide * 0.42, y: 0, wide: size, high: size };
    const line: Box = { x: song.x + song.wide / 2, y: 0, wide: song.wide, high: song.high * 2 };
    const plates = Object.fromEntries(Object.entries(traces).map(([name, trace]) => [name, { count: trace.count, points: trace.table(this.stage.gl) }])) as Composed["plates"];
    this.made = { left, right, top, bottom, plates, boxes: { title: { go, turn, song: line }, credits: { go, turn: back, song: line } } };
  }

  private column(tall: boolean, room: number) {
    const body = tall ? 27 : 24;
    const cut = (text: string) => {
      const end = text.indexOf(". ") + 1;
      return [text.slice(0, end), text.slice(end + 1)] as const;
    };
    const [motion, funding] = cut(MOTION);
    const [quakes, source] = cut(QUAKES);
    const lines: Line[] = tall
      ? [
          { text: TITLE, size: 54, before: 0 },
          { text: MAKER, size: 33, before: 40 },
          { text: "from the album", size: body, before: 10 },
          { text: ALBUM, size: 33, before: 6 },
          { text: MOTION, size: body, before: 64 },
          { text: QUAKES, size: body, before: 38 },
          { text: DRAWN, size: body, before: 38 },
        ]
      : [
          { text: TITLE, size: 54, before: 0 },
          { text: `${MAKER}, from the album ${ALBUM}`, size: 31, before: 22 },
          { text: motion, size: body, before: 52 },
          { text: funding, size: body, before: 4 },
          { text: quakes, size: body, before: 34 },
          { text: source, size: body, before: 4 },
          { text: DRAWN, size: body, before: 34 },
        ];
    return (share: number) => {
      const texts: Array<{ text: Text; y: number; step: number }> = [];
      let y = 0;
      lines.forEach((line, index) => {
        const scale = line.size * share;
        const step = scale * 2.95;
        const text = lay(line.text, scale, room, 5 + index * 3);
        y += line.before * share + scale * 2;
        texts.push({ text, y, step });
        y += (text.rows - 1) * step + scale * 0.95;
      });
      return { texts, high: y };
    };
  }

  view(layout: Layout, end: View, at: number, dive: number): View {
    const { made } = this;
    const zoom = layout.unit / FRONT;
    const middle = (made.left + (layout.tall ? made.right : made.right * 0.3)) / 2;
    const flat = end.drum <= 0;
    const drum = flat ? RADIUS : glide(RADIUS, end.drum, dive);
    return {
      tip: layout.tip,
      at: [end.at[0] + at, end.at[1]],
      zoom: glide(zoom, flat ? end.zoom / FRONT : end.zoom, dive),
      drum,
      turn: mix(-middle / RADIUS, flat ? 0 : end.turn, dive),
      lean: mix(LEAN, flat ? 0 : end.lean, dive),
      reach: drum * (flat ? REACH : mix(REACH, end.reach / end.drum, dive)),
    };
  }

  box(layout: Layout, page: Page, spot: Spot): Box {
    const { x, y, wide, high } = this.made.boxes[page][spot];
    const view = this.view(layout, flatView(layout.tip, [0, 0], 1), 0, 0);
    const a = project(view, x - wide / 2, y - high / 2);
    const b = project(view, x + wide / 2, y + high / 2);
    return { x: (a[0] + b[0]) / 2, y: layout.h - (a[1] + b[1]) / 2, wide: Math.abs(b[0] - a[0]), high: Math.abs(b[1] - a[1]) };
  }

  draw(layout: Layout, scene: Scene) {
    const { stage, made } = this;
    const { base, at, written, dive, lift, show = 1, flex = [0, 0], played, alone, near, focus } = scene;
    const { plates } = made;
    const view = this.view(layout, base.view, at, dive);
    const bold = layout.tall ? 1.25 : 1;
    const put = (plate: Plate, place: number, { width, now = 1e9, press = 0.25, seed = 3.1, live = false, soft = 0 }: Ink) =>
      stage.trace.draw({ view: { ...view, at: [at - place, 0] }, size: stage.size, grain: stage.grain.texture, now, points: plate.points, first: 0, last: plate.count, line: { width, press, shade: 1, swing: 1 }, soft, tapered: !live, seed });
    const line = (place: number, now: number) => {
      const soft = now < 1 ? NEAR : 0;
      put(plates.song, place, { width: (played ? 3.1 : 1.9) * bold, now, soft, press: 0.3, seed: 4.1, live: true });
      put(plates.line, place, { width: 2.1 * bold, now, press: 0.3, seed: 4.1 });
      put(plates.mark, place, { width: (4.3 + near.go * 1.9) * bold, now, soft, press: 0.18, seed: 5.1, live: true });
      if (focus === "go") put(plates.goRing, place, { width: 2.6, seed: 9.3 });
      if (focus === "seek") put(plates.songRing, place, { width: 2.2, seed: 7.7 });
    };
    stage.begin();
    if (!alone && at < STRIP * 0.8) {
      put(plates.title, 0, { width: 4.1 * bold });
      if (written >= 1) {
        put(plates.words, 0, { width: 2.3 + near.turn * 1.1 });
        put(plates.care, 0, { width: 2.3 });
        if (focus === "turn") put(plates.turnRing, 0, { width: 2.2, seed: 7.7 });
      }
      line(0, written);
    }
    if (alone || at > STRIP * 0.1) {
      put(plates.credits, STRIP, { width: 2.35 * (layout.tall ? 1.1 : 1), press: 0.18 });
      if (!alone) {
        put(plates.back, STRIP, { width: 2.3 + near.turn * 1.1 });
        if (focus === "turn") put(plates.backRing, STRIP, { width: 2.2, seed: 7.7 });
      }
      line(STRIP, 1);
    }
    const { paper } = base;
    const end = base.view;
    const sure = smooth(0.75, 1, dive);
    stage.finish(view, {
      ...paper,
      bottom: mix(end.at[1] + made.bottom, paper.bottom, sure),
      top: mix(end.at[1] + made.top, paper.top, sure),
      soft: 34,
      gain: mix(0.6, paper.gain ?? 0.66, dive),
      needle: { angle: mix(0.13, paper.needle.angle, dive), scale: glide(layout.unit * 2.1, paper.needle.scale, dive), lift, show, flex },
    });
  }
}
