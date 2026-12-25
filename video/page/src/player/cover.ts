import { glide, mix } from "../../../mv/stage/src/track.ts";
import type { Film } from "../../../trailer/src/film.ts";
import { BASE, END, HEAD, MARGIN, TOP, WIDE } from "../../../trailer/src/sheet.ts";
import type { Layout, Shot } from "../../../trailer/src/shots.ts";

export type Box = { x: number; y: number; size: number };
export type Spot = { x: number; y: number };
export type Scene = { box: Box; at: Spot; lift: number; flex: [number, number]; dive: number };

export const SHEET = WIDE + 2 * MARGIN;
const NEAR = { wide: [1.15, 0.68, 0.27], tall: [0.95, 0.76, 0.34] } as const;

export class Cover {
  readonly rest: Spot;
  private readonly when: number;
  private marked = "";

  constructor(private readonly film: Film) {
    this.when = film.closing.dark - 0.05;
    this.rest = { x: film.closing.right, y: BASE };
  }

  forget() {
    this.marked = "";
  }

  spot(line: number, share: number): Spot {
    const { path, score } = this.film;
    const row = score.rows[line]!;
    const x = mix(HEAD, END, share);
    let [low, high] = [row.from, row.end];
    for (let turn = 0; turn < 22; turn++) {
      const middle = (low + high) / 2;
      if (path.spot(middle).x < x) low = middle;
      else high = middle;
    }
    return { x, y: path.spot(low).y };
  }

  private shot({ w, h, tall, unit }: Layout, { box, at, lift, flex, dive }: Scene): Shot {
    const far = box.size / SHEET;
    const [near, x, y] = tall ? NEAR.tall : NEAR.wide;
    const here = [box.x + (MARGIN + at.x) * far, h - box.y - (TOP + MARGIN - at.y) * far] as const;
    const there = [w * x, h * y] as const;
    const zoom = glide(far, near * unit, dive);
    const share = dive ? (zoom - far) / (near * unit - far) : 0;
    return { tip: [mix(here[0], there[0], share), mix(here[1], there[1], share)], at: [at.x, at.y], zoom, drum: 0, turn: 0, lean: 0, flat: true, over: false, pen: { lift, flex } };
  }

  draw(layout: Layout, scene: Scene) {
    const { scroll } = this.film;
    const { x, y, size } = scene.box;
    const shot = this.shot(layout, scene);
    const key = scene.dive ? "" : [layout.w, layout.h, x, y, size].join();
    if (!key || key !== this.marked) scroll.mark(this.when, layout, shot);
    this.marked = key;
    scroll.finish(this.when, layout, shot);
  }
}
