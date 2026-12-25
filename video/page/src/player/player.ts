import { LEAD } from "../../../mv/src/player/lead.ts";
import { Pace } from "../../../mv/src/player/pace.ts";
import { Sharp } from "../../../mv/src/player/sharp.ts";
import { readMoves } from "../../../mv/stage/src/pose.ts";
import { clamp, smooth } from "../../../mv/stage/src/track.ts";
import { Film } from "../../../trailer/src/film.ts";
import type { Area } from "../../../trailer/src/player/player.ts";
import { ease, second, Transport } from "../../../trailer/src/player/transport.ts";
import { layoutOf, type Layout } from "../../../trailer/src/shots.ts";
import type { Card } from "../card.ts";
import { Cover, type Box, type Scene } from "./cover.ts";
import { Deck } from "./deck.ts";
import { Library } from "./library.ts";
import { Rail, type Spot } from "./rail.ts";

export const ALBUM = 12;

const CAP = 2;
const BUDGET = 2560 * 1440;
const SETTLE = 0.2;
const WORK = 7;
const SOON = 45;
const DIG = 0.5;
const HANG = 0.8;

export type Way = "heard" | "start" | "next";
type Plan = { from: number; arrive: number; cut: number; due: number };

const song = (card: Card) => "songs/" + card.slug + ".mp3";

export class Player {
  view: "cover" | "song" = "cover";
  line: number | undefined;
  aimed: number | undefined;
  area!: Area;
  sleeve: Box = { x: 0, y: 0, size: 100 };
  film?: Film;
  rail?: Rail;
  focused: () => Spot | undefined = () => undefined;
  dive = 0;
  readonly near = { go: 0, back: 0 };
  readonly over = { back: false };
  readonly transport = new Transport(
    () => this.ask(),
    () => this.refused(),
  );
  readonly deck = new Deck({
    changed: () => {
      this.ask();
      this.told();
    },
    passed: () => this.ahead(),
    over: () => this.finish(),
    failed: () => this.failed(),
  });
  private cover?: Cover;
  private library?: Library;
  private plan?: Plan;
  private at: { x: number; y: number } | undefined;
  private lift = HANG;
  private shown?: unknown;
  private met = false;
  private readonly sharp = new Sharp();
  private readonly pace = new Pace((real) => this.paint(real));
  private lost = false;
  private painted = 0;
  private resting = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly cards: Card[],
    private readonly calm: () => boolean,
    private readonly told: () => void,
    private readonly say: (text: string) => void,
  ) {}

  get card() {
    return this.line === undefined ? undefined : this.cards[this.line];
  }

  get overdue() {
    return !!this.plan && this.transport.now > this.plan.due;
  }

  get diving() {
    return this.dive > 0.02 || (!!this.plan && this.transport.now > this.plan.from + 0.02);
  }

  ask() {
    this.pace.ask();
  }

  raise(score: ArrayBuffer, clips: ArrayBuffer) {
    this.lost = false;
    const film = (this.film = new Film(this.canvas, score, clips));
    const { bench } = film;
    this.cover = new Cover(film);
    this.rail = new Rail(film.stage);
    this.shown = undefined;
    this.library = new Library(
      bench,
      readMoves(clips),
      this.cards.map((card) => "songs/" + card.slug + ".data.json"),
      () => this.ask(),
    );
    this.sharp.judge(this.probe(9));
    if (this.line !== undefined) this.want(this.line);
    this.ask();
  }

  lose() {
    this.lost = true;
  }

  fit(area: Area, sleeve: Box) {
    this.area = area;
    this.sleeve = sleeve;
    this.shown = undefined;
    this.sharp.pause();
    if (this.film && !this.lost && this.paint(second())) this.ask();
  }

  private want(line: number) {
    this.library?.want(line).catch(() => {
      if (line !== this.line) return;
      this.plan = undefined;
      this.say("この曲の記録紙を読み込めませんでした。音だけを流します。");
      this.ask();
    });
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
    for (let pass = 0; pass < (best < 0.06 ? 4 : 2); pass++) {
      const from = performance.now();
      film.draw(now + pass * 0.05, w, h);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      best = Math.min(best, (performance.now() - from) / 1000);
    }
    return best;
  }

  private paint(real: number, crisp = false): boolean {
    clearTimeout(this.resting);
    if (this.lost || !this.area) return false;
    const { transport, sharp, card, library } = this;
    const gap = Math.max(0, real - this.painted);
    this.painted = Math.max(this.painted, real);
    library?.work(this.view === "song" ? 3 : WORK);
    const before = transport.now;
    let busy = !!library?.busy;
    if (card) {
      busy = transport.tick(real, gap) || busy;
      if (transport.ended && !transport.scrubbing) {
        this.finish();
        return true;
      }
      this.ahead();
      this.deck.pump();
      this.turnOver();
    }
    if (this.film) {
      const layout = this.layout(crisp || (this.view === "cover" && !this.diving) ? 1 : sharp.scale);
      busy = (this.view === "song" ? this.song(layout, before, gap) : this.sheet(layout, gap)) || busy;
    }
    this.told();
    if (!busy && !crisp && sharp.level > 0) this.resting = window.setTimeout(() => !this.pace.asked && this.paint(second(), true), SETTLE * 1000);
    return busy;
  }

  private turnOver() {
    const { plan, transport, library, card } = this;
    if (!plan || transport.now < plan.cut - 1e-3) return;
    if (library?.line !== this.line) {
      while (plan.cut <= transport.now) plan.cut += card!.bar;
      return;
    }
    this.plan = undefined;
    this.view = "song";
    this.aimed = undefined;
    this.dive = 0;
    if (!this.met) transport.show();
    this.met = true;
  }

  private song(layout: Layout, before: number, gap: number) {
    const { library, rail, transport, sharp, near, area, card } = this;
    const { sheet } = library!;
    if (!sheet) return false;
    if (this.shown !== sheet) {
      rail!.compose({ wide: area.wide, high: area.high, safe: area.safe, tip: area.high * 0.2, score: sheet.tune.score, title: card!.title });
      this.shown = sheet;
    }
    if (transport.moving) {
      sharp.aim(this.pace.goal);
      sharp.tick(gap, sheet.camera.cuts.some(({ sec }) => sec > before && sec <= transport.now));
    }
    this.cover!.forget();
    sheet.draw(transport.now, layout, transport.lift);
    const goal = this.over.back ? 1 : 0;
    near.back = ease(near.back, goal, Math.min(gap, 0.1), 0.07);
    near.go = transport.near;
    const focus = this.focused();
    if (transport.rise > 0) rail!.draw({ rise: smooth(0, 1, transport.rise), now: Math.max(0, transport.now), playing: transport.going, muted: this.deck.muted, near, ...(transport.pointer === undefined ? {} : { pointer: transport.pointer }), ...(focus ? { focus } : {}) }, layout.w / area.wide);
    return near.back !== goal;
  }

  private spot() {
    const { cover, cards, line, aimed, transport } = this;
    if (line !== undefined) return cover!.spot(line, clamp(transport.now / cards[line]!.seconds));
    if (aimed !== undefined && aimed < ALBUM) return cover!.spot(aimed, cards[aimed]!.cut / cards[aimed]!.seconds);
    return cover!.rest;
  }

  private sheet(layout: Layout, gap: number) {
    const { cover, transport, plan, library, line, sleeve, area } = this;
    const step = Math.min(gap, 0.1);
    const calm = this.calm();
    const goal = this.spot();
    const here = (this.at ??= { ...goal });
    const far = Math.hypot(goal.x - here.x, goal.y - here.y);
    const pull = calm ? 0 : Math.exp(-step / 0.075);
    here.x = goal.x + (here.x - goal.x) * pull;
    here.y = goal.y + (here.y - goal.y) * pull;
    if (far < 0.6) Object.assign(here, goal);
    const down = line !== undefined && transport.moving && transport.now > -0.05 && far < 160;
    const lifted = down ? 0 : HANG;
    this.lift = ease(this.lift, lifted, step, 0.05);
    if (calm) this.dive = 0;
    else if (plan) {
      const share = clamp((transport.now - plan.from) / Math.max(0.05, plan.arrive - plan.from));
      this.dive = Math.max(this.dive * Math.exp(-step / 0.1), share * share * (3 - 2 * share));
    } else this.dive = ease(this.dive, 0, step, 0.11);
    const scale = layout.w / area.wide;
    const box = { x: sleeve.x * scale, y: sleeve.y * scale, size: sleeve.size * scale };
    const flex: Scene["flex"] = down && library?.line === line ? library!.sheet!.scroll.flexAt(transport.now) : [0, 0];
    cover!.draw(layout, { box, at: here, lift: this.lift, flex, dive: this.dive });
    return !!plan || far >= 0.6 || this.lift !== lifted || this.dive > 0;
  }

  private ahead() {
    const { card, cards, deck, library } = this;
    const line = this.line! + 1;
    if (!card || !cards[line] || deck.time < card.seconds - SOON) return;
    deck.follow(song(cards[line]), card.seconds + card.gap);
    library?.fetch(line).catch(() => {});
  }

  aim(line: number | undefined) {
    if (line === this.aimed) return;
    this.aimed = line;
    this.told();
    this.ask();
  }

  press(line: number) {
    if (line === ALBUM) this.enter(0, "start");
    else if (line === this.line) this.dig();
    else this.enter(line, "heard");
  }

  enter(line: number, way: Way) {
    const { transport, deck } = this;
    const card = this.cards[line]!;
    const taken = way === "next" && deck.take(song(card));
    const from = taken ? deck.time : way === "heard" ? card.from : way === "start" ? -LEAD : 0;
    const cut = way === "heard" ? card.cut : way === "start" ? 0 : card.bar * 2;
    this.leave();
    this.line = line;
    this.aimed = undefined;
    this.plan = this.film && { from: way === "next" ? 0 : from, arrive: way === "heard" ? card.arrive : cut, cut, due: cut };
    transport.sound = deck;
    transport.long = { seconds: card.seconds, step: card.bar * 4 };
    transport.cue(from);
    this.want(line);
    if (!taken) deck.open(song(card), from).catch((error: Error) => error.name === "NotAllowedError" && this.refused());
    this.told();
    this.ask();
  }

  private dig() {
    const { transport } = this;
    const { now } = transport;
    this.aimed = undefined;
    const cut = now + DIG;
    this.plan = this.film && { from: now, arrive: cut, cut, due: cut };
    if (!transport.going) transport.play();
    this.ask();
  }

  leave() {
    if (this.view === "song") {
      this.view = "cover";
      this.dive = this.calm() ? 0 : 1;
      this.at = this.cover && { ...this.spot() };
      this.lift = this.transport.lift;
    }
    this.plan = undefined;
    this.transport.hide();
    this.told();
    this.ask();
  }

  finish() {
    const { line } = this;
    if (line === undefined) return;
    if (line + 1 < this.cards.length) return this.enter(line + 1, "next");
    this.stop();
  }

  private stop() {
    this.leave();
    this.deck.halt();
    this.transport.clear();
    this.line = undefined;
    this.told();
    this.ask();
  }

  private refused() {
    this.plan = undefined;
    this.told();
    this.ask();
  }

  private failed() {
    this.stop();
    this.say("音を読み込めませんでした。通信を確かめて、もう一度押してください。");
  }

  toggle() {
    if (this.line === undefined) this.enter(0, "start");
    else this.transport.toggle();
    this.told();
  }

  step(songs: number) {
    if (this.line === undefined) return;
    const next = this.line + songs;
    if (next >= 0 && next < this.cards.length) this.enter(next, "heard");
  }
}
