import type { Safe } from "../../../mv/src/player/sheet.ts";
import { lay, pen, type Text } from "../../../mv/src/player/letter.ts";
import { goMark, ring, songLine, straight, type Span } from "../../../mv/src/player/line.ts";
import { CAUTION, MOTION } from "../../../mv/src/player/words.ts";
import type { Song } from "../../../mv/src/song.ts";
import { Trace } from "../../../mv/stage/src/trace.ts";
import { clamp, glide, mix } from "../../../mv/stage/src/track.ts";
import { project, type View } from "../../../mv/stage/src/view.ts";
import type { Film } from "../film.ts";
import { DRUM, REACH, turnOf, type Layout, type Shot } from "../shots.ts";

export type Page = "title" | "close";
export type Link = "album" | "video";
export type Spot = "go" | "seek" | Link;
export type Box = { x: number; y: number; wide: number; high: number };
export type Scene = { page: Page; at: number; written: number; dive: number; lift: number; flex?: [number, number]; near: Record<"go" | Link, number>; focus?: Spot };

type Plate = { points: WebGLTexture; count: number };
type Line = { text: string; size: number; before: number; link?: Link };
type Row = { text: Text; y: number; step: number; link?: Link };
type Made = { left: number; right: number; plates: Map<string, Plate>; boxes: Partial<Record<Spot, Box>> };

export const CREDITS = MOTION + " Every line in the film is drawn by code from this data and the twelve songs.";

const HOME = -1400;
const FACE = REACH / (REACH - 1);
const NEAR = 46;

const WORDS: Record<Page, (tall: boolean) => { above: Line[]; below: Line[] }> = {
  title: (tall) => ({
    above: [{ text: "Proof Mass", size: tall ? 132 : 112, before: 0 }],
    below: [
      { text: "twelve songs in two minutes", size: tall ? 34 : 27, before: 0 },
      { text: CAUTION, size: tall ? 25 : 19, before: tall ? 44 : 30 },
    ],
  }),
  close: (tall) => ({
    above: [
      { text: "Did You Feel It?", size: tall ? 104 : 92, before: 0 },
      { text: "Proof Mass", size: tall ? 46 : 40, before: tall ? 26 : 18 },
    ],
    below: [
      { text: "the album", size: tall ? 48 : 36, before: 0, link: "album" },
      { text: "Thirty a Second,\nthe film", size: tall ? 48 : 36, before: tall ? 34 : 16, link: "video" },
      { text: CREDITS, size: tall ? 25 : 19, before: tall ? 60 : 34 },
    ],
  }),
};

const wrapped = (words: string, scale: number, room: number, seed: number): Text => {
  const text = lay(words.replaceAll("\n", " "), scale, room, seed);
  const parts = words.split("\n");
  if (text.rows === 1 || parts.length === 1) return text;
  return parts.map((part, index) => lay(part, scale, room, seed + index * 17)).reduce((above, below) => ({ ...above, words: [...above.words, ...below.words.map((word) => ({ ...word, row: word.row + above.rows }))], rows: above.rows + below.rows, wide: Math.max(above.wide, below.wide) }));
};

const column = (lines: Line[], room: number, share: number) => {
  const rows: Row[] = [];
  let y = 0;
  lines.forEach(({ text: words, size, before, link }, index) => {
    const scale = size * share;
    const step = scale * 2.95;
    const text = wrapped(words, scale, room, 4 + index * 3);
    y += (index ? before * share : 0) + scale * 2;
    rows.push({ text, y, step, ...(link ? { link } : {}) });
    y += (text.rows - 1) * step + scale * 0.95;
  });
  return { rows, high: y };
};

const fitted = (lines: Line[], room: number, high: number) => {
  let share = 1;
  let made = column(lines, room, share);
  while (made.high > high && share > 0.5) made = column(lines, room, (share -= 0.03));
  return made;
};

export class Front {
  private made?: Record<Page, Made>;

  constructor(private readonly film: Film) {}

  get left() {
    return this.made?.title.left ?? 0;
  }

  compose(layout: Layout, tip: [number, number], safe: Safe) {
    const { gl } = this.film.stage;
    if (this.made) for (const { plates } of Object.values(this.made)) for (const { points } of plates.values()) gl.deleteTexture(points);
    this.made = { title: this.page("title", layout, tip, safe), close: this.page("close", layout, tip, safe) };
  }

  private page(name: Page, { w, h, tall, unit }: Layout, tip: [number, number], safe: Safe): Made {
    const edge = tall ? 74 : 92;
    const left = Math.max(edge, safe.left / unit + 34) - tip[0] / unit;
    const right = (w - tip[0]) / unit - Math.max(edge, safe.right / unit + 34);
    const up = (h - tip[1]) / unit - Math.max(edge, safe.top / unit + 24);
    const down = tip[1] / unit - Math.max(tall ? 70 : 44, safe.bottom / unit + 18);
    const size = tall ? 150 : 116;
    const gap = tall ? 60 : 74;
    const before = tall ? 34 : 52;
    const mark: Span = { x: -gap - size * 0.86, y: 0, wide: size * 0.86, high: size };
    const song: Span = { x: left, y: 0, wide: mark.x - before - left, high: tall ? 58 : 62 };
    const birth = (x: number) => clamp((x - left) / -left);
    const traces = new Map<string, Trace>();
    const on = (plate: string) => {
      const known = traces.get(plate) ?? new Trace();
      traces.set(plate, known);
      return known;
    };
    songLine(on("song"), this.film.score as unknown as Song, song, tall ? 9.5 : 7.5, birth);
    straight(on("line"), mark.x - before, mark.x, 0, birth);
    straight(on("line"), -gap, 0, 0, birth);
    goMark(on("mark"), mark, 9, birth);
    ring(on("go"), { x: mark.x + mark.wide * 0.4, y: 0, wide: size * 1.62, high: size * 1.72 }, 2);
    for (const below of [30, 36]) straight(on("seek"), left - 4, left + song.wide + 4, -song.high - below);
    const boxes: Made["boxes"] = {
      go: { x: mark.x + mark.wide * 0.42, y: 0, wide: size, high: size },
      seek: { x: song.x + song.wide / 2, y: 0, wide: song.wide, high: song.high * 2 },
    };
    const { above, below } = WORDS[name](tall);
    const [over, under] = tall ? [190, 176] : [150, 112];
    const upper = fitted(above, right - left, up - over);
    const lower = fitted(below, right - left, down - under);
    const place = ({ text, y, step, link }: Row, from: number) => {
      const base = from - y;
      pen(on(link ?? "words"), text, left, base, { step });
      if (!link) return;
      const foot = base - text.scale * 0.62;
      for (const pass of [0, 1]) straight(on(link + "-ring"), left - 6 + pass * 4, left + text.wide + 10 - pass * 6, foot - pass * text.scale * 0.2);
      boxes[link] = { x: left + text.wide / 2, y: base + text.scale * 0.6, wide: text.wide, high: text.scale * 2.6 };
    };
    for (const row of upper.rows) place(row, over + upper.high);
    for (const row of lower.rows) place(row, -under);
    const { gl } = this.film.stage;
    return { left, right, boxes, plates: new Map([...traces].map(([key, trace]) => [key, { count: trace.count, points: trace.table(gl) }])) };
  }

  shot({ w, unit }: Layout, tip: [number, number], at: number, dive: number, end: Shot): Shot {
    const zoom = glide(unit / FACE, end.zoom, dive);
    return { tip, at: [HOME + at, 0], zoom, drum: DRUM, turn: turnOf(tip[0], w, DRUM, zoom), lean: mix(0.05, end.lean, dive), flat: false, over: false, endless: true };
  }

  run(u: number, end: Shot, speed: number) {
    const far = end.at[0] - HOME;
    return far * (3 * u * u - 2 * u ** 3) + speed * (u ** 3 - u * u);
  }

  box(layout: Layout, tip: [number, number], page: Page, spot: Spot): Box | undefined {
    const box = this.made?.[page].boxes[spot];
    if (!box) return undefined;
    const shot = this.shot(layout, tip, 0, 0, { zoom: layout.unit, lean: 0 } as Shot);
    const view: View = { ...shot, at: [0, 0], reach: DRUM * REACH };
    const a = project(view, box.x - box.wide / 2, box.y - box.high / 2);
    const b = project(view, box.x + box.wide / 2, box.y + box.high / 2);
    return { x: (a[0] + b[0]) / 2, y: layout.h - (a[1] + b[1]) / 2, wide: Math.abs(b[0] - a[0]), high: Math.abs(b[1] - a[1]) };
  }

  draw(layout: Layout, tip: [number, number], end: Shot, { page, at, written, dive, lift, flex = [0, 0], near, focus }: Scene) {
    const { film, made } = this;
    if (!made) return;
    const { stage } = film;
    const { plates } = made[page];
    const bold = layout.tall ? 1.25 : 1;
    const shot = { ...this.shot(layout, tip, at, dive, end), pen: { lift, flex } };
    const marks = (view: View) => {
      const put = (name: string, width: number, options: { now?: number; press?: number; seed?: number; live?: boolean; soft?: number } = {}) => {
        const { now = 1e9, press = 0.25, seed = 3.1, live = false, soft = 0 } = options;
        const plate = plates.get(name);
        if (!plate) return;
        stage.trace.draw({ view: { ...view, at: [at, 0] }, size: stage.size, grain: stage.grain.texture, now, points: plate.points, first: 0, last: plate.count, line: { width, press, shade: 1, swing: 1 }, soft, tapered: !live, seed });
      };
      const soft = written < 1 ? NEAR : 0;
      put("song", (page === "close" ? 3.1 : 1.9) * bold, { now: written, soft, press: 0.3, seed: 4.1, live: true });
      put("line", 2.1 * bold, { now: written, press: 0.3, seed: 4.1 });
      put("mark", (4.3 + near.go * 1.9) * bold, { now: written, soft, press: 0.18, seed: 5.1, live: true });
      if (written < 1) return;
      put("words", 3.4 * bold, { press: 0.2 });
      for (const link of ["album", "video"] as const) {
        put(link, (2.8 + near[link] * 1.3) * bold, { press: 0.2 });
        if (focus === link) put(link + "-ring", 2.2, { seed: 7.7 });
      }
      if (focus === "go") put("go", 2.6, { seed: 9.3 });
      if (focus === "seek") put("seek", 2.2, { seed: 7.7 });
    };
    film.render(-1, layout, shot, marks);
  }
}
