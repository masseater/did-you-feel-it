import { LEAD } from "../../../mv/src/player/lead.ts";
import { Pace } from "../../../mv/src/player/pace.ts";
import type { Safe } from "../../../mv/src/player/sheet.ts";
import { Sharp } from "../../../mv/src/player/sharp.ts";
import { Veil, type Bar } from "../../../mv/src/player/veil.ts";
import type { Song } from "../../../mv/src/song.ts";
import { clamp, smooth } from "../../../mv/stage/src/track.ts";
import { Film } from "../film.ts";
import { layoutOf, type Layout } from "../shots.ts";
import { Front, type Link, type Spot } from "./front.ts";
import { ease, second, Transport, type Voice } from "./transport.ts";

const REST = 1;
const WRITE = 1.4;
const QUIVER = 1.4;
const SETTLE = 0.2;
const CAP = 2;
const BUDGET = 2560 * 1440;
const PATIENCE = 700;

export type Area = { wide: number; high: number; safe: Safe };

const tremor = (since: number): [number, number] => {
  if (since < 0 || since > QUIVER) return [0, 0];
  const value = Math.exp(-since * 4) * Math.sin(since * Math.PI * 2 * 9);
  return [value * 9, value * 7];
};

export class Player {
  stand: "title" | "playing" | "close" = "title";
  progress = 0;
  written = 0;
  film?: Film;
  front?: Front;
  bar!: Bar;
  area!: Area;
  focused: () => Spot | undefined = () => undefined;
  readonly over: Record<Link, boolean> = { album: false, video: false };
  readonly transport = new Transport(
    () => this.ask(),
    () => {
      if (this.transport.now < 0) this.stand = "title";
    },
  );
  private veil?: Veil;
  private readonly near: Record<Link, number> = { album: 0, video: 0 };
  private readonly sharp = new Sharp();
  private readonly pace = new Pace((real) => this.paint(real));
  private lift = 0;
  private trembled = -QUIVER;
  private eager = false;
  private lost = false;
  private painted = 0;
  private resting = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly calm: () => boolean,
    private readonly told: () => void,
  ) {}

  get ready() {
    return this.written >= 1;
  }

  ask() {
    this.pace.ask();
  }

  raise(score: ArrayBuffer, clips: ArrayBuffer, area: Area) {
    this.lost = false;
    const film = (this.film = new Film(this.canvas, score, clips));
    this.front = new Front(film);
    this.veil = new Veil(film.stage, film.score as unknown as Song);
    this.transport.long = { seconds: film.score.seconds, step: 1 };
    this.fit(area);
    this.sharp.judge(this.probe(9));
    this.warm();
    this.ask();
  }

  lose() {
    this.lost = true;
  }

  fit(area: Area) {
    this.area = area;
    if (!this.film || this.lost) return;
    const { wide, high, safe } = area;
    const layout = layoutOf(wide, high);
    this.front!.compose(layout, this.tip(layout), safe);
    this.bar = this.veil!.compose(wide, high, high * 0.2, safe);
    this.sharp.pause();
    if (this.paint(second())) this.ask();
  }

  tip(layout: Layout) {
    return this.film!.camera.shot(0, layout).tip;
  }

  private layout(share: number) {
    const { wide, high } = this.area;
    const scale = Math.min(devicePixelRatio, CAP, Math.sqrt(BUDGET / (wide * high))) * share;
    return layoutOf(Math.max(2, Math.round(wide * scale)), Math.max(2, Math.round(high * scale)));
  }

  private probe(now: number) {
    const film = this.film!;
    const { gl } = film.stage;
    const { w, h } = this.layout(1);
    const pixel = new Uint8Array(4);
    let best = Infinity;
    for (let pass = 0; pass < (best < 0.06 ? 5 : 2); pass++) {
      const from = performance.now();
      film.draw(now + pass * 0.05, w, h);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      best = Math.min(best, (performance.now() - from) / 1000);
    }
    return best;
  }

  private warm() {
    const film = this.film!;
    const { gl } = film.stage;
    const { w, h } = layoutOf(Math.round(this.area.wide / 6), Math.round(this.area.high / 6));
    const pixel = new Uint8Array(4);
    const until = performance.now() + PATIENCE;
    for (const sec of [film.closing.sea + 2, ...film.camera.cutTimes]) {
      film.draw(sec + 0.01, w, h);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (performance.now() > until) return;
    }
  }

  private paint(real: number, crisp = false) {
    clearTimeout(this.resting);
    const { film, sharp } = this;
    if (!film || this.lost) return false;
    const gap = Math.max(0, real - this.painted);
    this.painted = Math.max(this.painted, real);
    const layout = this.layout(crisp ? 1 : sharp.scale);
    const busy = this[this.stand](layout, real, gap);
    this.told();
    if (!busy && !crisp && sharp.level > 0) this.resting = window.setTimeout(() => !this.pace.asked && this.paint(second(), true), SETTLE * 1000);
    return busy;
  }

  private warmth(gap: number) {
    const { near, over, transport } = this;
    let busy = false;
    for (const link of ["album", "video"] as const) {
      const goal = over[link] ? 1 : 0;
      near[link] = ease(near[link], goal, Math.min(gap, 0.1), 0.07);
      busy ||= near[link] !== goal;
    }
    const goal = transport.over ? 1 : 0;
    transport.near = ease(transport.near, goal, Math.min(gap, 0.1), 0.07);
    return busy || transport.near !== goal;
  }

  private paper(layout: Layout, page: "title" | "close", at: number, dive = 0, flex?: [number, number]) {
    const { front, film, near, transport } = this;
    const tip = this.tip(layout);
    front!.draw(layout, tip, film!.camera.shot(0, layout), { page, at, written: page === "close" ? 1 : this.written, dive, lift: this.lift, near: { ...near, go: transport.near }, focus: this.focused(), ...(flex ? { flex } : {}) });
  }

  private title(layout: Layout, real: number, gap: number) {
    this.written = Math.min(this.progress, this.written + Math.min(gap, 0.034) / (this.calm() ? 0.2 : WRITE));
    this.lift = ease(this.lift, this.ready ? REST : 0, Math.min(gap, 0.1), 0.13);
    const warming = this.warmth(gap);
    const shaken = real - this.trembled;
    this.paper(layout, "title", this.front!.left * (1 - this.written), 0, tremor(shaken));
    if (!this.ready || this.lift !== REST) return true;
    if (this.eager) {
      this.start();
      return true;
    }
    if (warming || (shaken >= 0 && shaken < QUIVER)) return true;
    if (this.calm() || this.sharp.level > 0) return false;
    if (shaken > 0) this.trembled = real + 2.5 + ((real * 7.3) % 1) * 4;
    this.pace.askIn(this.trembled - real);
    return false;
  }

  private lead(layout: Layout) {
    const { film, front, transport } = this;
    const u = clamp((transport.now + LEAD) / LEAD);
    const end = film!.camera.shot(0, layout);
    this.lift = REST;
    const still = this.calm() && u < 1;
    this.paper(layout, "title", still ? 0 : front!.run(u, end, film!.path.speed * LEAD), still ? 0 : smooth(0.06, 1, u));
  }

  private playing(layout: Layout, real: number, gap: number) {
    const { film, transport, sharp, veil } = this;
    const { sound } = transport;
    if (!sound) return false;
    const before = transport.now;
    const busy = transport.tick(real, gap);
    if (transport.moving) {
      sharp.aim(this.pace.goal);
      sharp.tick(gap, film!.camera.cutTimes.some((cut) => cut > before && cut <= transport.now));
    }
    if (transport.ended) {
      this.finish();
      return this.close(layout, real, gap);
    }
    if (transport.now < 0) this.lead(layout);
    else film!.draw(transport.now, layout.w, layout.h, transport.lift);
    if (transport.rise > 0) veil!.draw(this.shown(sound), layout.w / this.area.wide);
    return busy;
  }

  private shown(sound: Voice) {
    const { transport } = this;
    const focus = this.focused();
    return { rise: smooth(0, 1, transport.rise), now: Math.max(0, transport.now), playing: transport.going, muted: sound.muted, near: transport.near, ...(transport.pointer === undefined ? {} : { pointer: transport.pointer }), ...(focus === "go" || focus === "seek" ? { focus } : {}) };
  }

  private close(layout: Layout, _real: number, gap: number) {
    this.lift = REST;
    const warming = this.warmth(gap);
    this.paper(layout, "close", 0);
    return warming;
  }

  private finish() {
    const { transport } = this;
    this.stand = "close";
    transport.clear();
    window.setTimeout(() => this.stand === "close" && transport.sound?.rewind(), 1500);
  }

  start() {
    if (!this.transport.sound || !this.ready) {
      this.eager = true;
      return;
    }
    this.eager = false;
    this.stand = "playing";
    this.transport.start();
  }

  toggle() {
    if (this.stand === "playing") this.transport.toggle();
    else this.start();
  }

  jump(sec: number) {
    const { transport, film } = this;
    if (!film || !transport.sound || this.stand === "title") return;
    const replay = this.stand === "close";
    this.stand = "playing";
    if (replay) transport.sound.rewind();
    transport.jump(sec);
    if (replay && !transport.ended) transport.play();
  }

  step(rows: number) {
    const { film, transport } = this;
    if (!film) return;
    const starts = [0, ...film.score.rows.map((row) => row.from), film.closing.asked - 0.5];
    const now = this.stand === "close" ? Infinity : transport.now;
    const here = starts.findLastIndex((sec) => sec <= now + 0.05);
    const back = rows < 0 && now - starts[Math.max(0, here)]! > 1.5 ? 1 : 0;
    this.jump(starts[clamp(here + rows + back, 0, starts.length - 1)]!);
  }
}
