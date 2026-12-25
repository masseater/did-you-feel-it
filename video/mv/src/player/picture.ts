import { readMoves } from "../../stage/src/pose.ts";
import { Stage } from "../../stage/src/stage.ts";
import { Film, SCENES, type SceneName } from "../film.ts";
import { LAMP, layoutOf, type Kit, type Layout } from "../frame.ts";
import { Pull } from "./pull.ts";
import { Sheet, STRIP, type Base, type Safe, type Scene } from "./sheet.ts";
import { Veil, type Bar, type Shown } from "./veil.ts";

export const NAMES = Object.keys(SCENES) as SceneName[];
export type Area = { wide: number; high: number; safe: Safe };

const CAP = 2;
const LEAST = 1600;
const BUDGET = 2560 * 1440;
export const DIVE = 140;

const PLAIN: Base = {
  view: { tip: [0, 0], at: [-DIVE, 0], zoom: 1, drum: 0, turn: 0, lean: 0, reach: 1 },
  paper: { bottom: 0, top: 0, soft: 34, ash: 0, needle: { angle: 0.13, scale: 1, lift: 0, show: 1 }, lamp: LAMP },
};

const lend = <Owner extends object>(owner: Owner, loan: Partial<Owner>, run: () => void) => {
  Object.assign(owner, loan);
  try {
    run();
  } finally {
    for (const name of Object.keys(loan)) Reflect.deleteProperty(owner, name);
  }
};

export class Picture {
  readonly film: Film;
  readonly sheet: Sheet;
  area!: Area;
  bar!: Bar;
  speed = 0;
  private readonly veil: Veil;
  private readonly pull: Pull;
  private readonly kit: Kit;
  private first?: { key: string; base: Base };
  private readonly turned = new Set<boolean>();

  constructor(canvas: HTMLCanvasElement, song: ArrayBuffer, clips: ArrayBuffer) {
    this.film = new Film(canvas, song, clips, []);
    const { stage } = this.film;
    this.kit = { song: this.film.song, stage, moves: readMoves(clips) };
    this.sheet = new Sheet(stage, this.film.song);
    this.veil = new Veil(stage, this.film.song);
    this.pull = new Pull(stage);
  }

  fit(area: Area) {
    this.area = area;
    const layout = layoutOf(area.wide, area.high);
    this.sheet.compose(layout, area.safe);
    this.bar = this.veil.compose(area.wide, area.high, layout.tip[1], area.safe);
  }

  layout(share: number) {
    const { wide, high } = this.area;
    const scale = Math.min(CAP, Math.max(devicePixelRatio, LEAST / Math.max(wide, high)), Math.sqrt(BUDGET / (wide * high))) * share;
    return layoutOf(Math.max(2, Math.round(wide * scale)), Math.max(2, Math.round(high * scale)));
  }

  build(name: SceneName) {
    const scene = SCENES[name](this.kit);
    this.film.scenes.push(scene);
    const small = layoutOf(Math.round(this.area.wide / 6), Math.round(this.area.high / 6));
    for (const share of [0.01, 0.5]) this.film.draw(scene.from + (scene.to - scene.from) * share, small.w, small.h);
    if (this.film.scenes.length === 1) this.speed = (this.base(0.02, small).view.at[0] - this.base(0, small).view.at[0]) / 0.02;
  }

  get warmed() {
    return this.turned.has(layoutOf(this.area.wide, this.area.high).tall);
  }

  warm() {
    if (this.warmed) return;
    const { w, h, tall } = layoutOf(Math.round(this.area.wide / 6), Math.round(this.area.high / 6));
    this.film.warm(w, h);
    this.film.draw(this.film.song.seconds - 0.1, w, h);
    this.turned.add(tall);
  }

  probe(now: number, { w, h }: Layout) {
    const { gl } = this.film.stage;
    const pixel = new Uint8Array(4);
    let best = Infinity;
    for (let pass = 0; pass < (best < 0.06 ? 5 : 2); pass++) {
      const from = performance.now();
      this.film.draw(now + pass * 0.05, w, h);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      best = Math.min(best, (performance.now() - from) / 1000);
    }
    return best;
  }

  private base(now: number, { w, h }: Layout): Base {
    let base = PLAIN;
    lend<Stage>(this.film.stage, { finish: (view, paper) => void (base = { view, paper }) }, () => this.film.draw(now, w, h));
    return base;
  }

  private start(layout: Layout): Base {
    if (this.film.scenes.length === 0) return PLAIN;
    const key = layout.w + "x" + layout.h;
    if (this.first?.key !== key) {
      const { view, paper } = this.base(0, layout);
      this.first = { key, base: { paper, view: { ...view, at: [view.at[0] - DIVE, view.at[1]] } } };
    }
    return this.first.base;
  }

  paper(layout: Layout, scene: Omit<Scene, "base">) {
    const base = this.start(layout);
    this.film.stage.resize(layout.w, layout.h);
    this.sheet.draw(layout, { ...scene, base });
  }

  play(layout: Layout, now: number, lift: number) {
    const { stage } = this.film;
    const draw = () => this.film.draw(now, layout.w, layout.h);
    if (lift <= 0) return draw();
    lend<Stage>(stage, { finish: (view, paper) => Stage.prototype.finish.call(stage, view, { ...paper, needle: { ...paper.needle, lift: Math.max(paper.needle.lift, lift) } }) }, draw);
  }

  close(layout: Layout, now: number, gone: number, scene: Omit<Scene, "base" | "alone" | "at" | "dive" | "written" | "played">) {
    if (gone < 1) this.pull.keep([layout.w, layout.h, now].join(), () => this.film.draw(now, layout.w, layout.h));
    else this.pull.drop();
    this.paper(layout, { ...scene, alone: true, at: STRIP, dive: 0, written: 1, played: true });
    this.pull.draw(gone, layout.unit);
  }

  cover(layout: Layout, shown: Shown) {
    this.veil.draw(shown, layout.w / this.area.wide);
  }
}
