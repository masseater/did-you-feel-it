import { clamp, mix, smooth } from "../../stage/src/track.ts";
import { Clock } from "./clock.ts";
import { LEAD } from "./lead.ts";
import { Pace } from "./pace.ts";
import { DIVE, NAMES, Picture, type Area } from "./picture.ts";
import { Sharp, STEPS } from "./sharp.ts";
import { STRIP, type Focus } from "./sheet.ts";
import type { Sound } from "./sound.ts";

const REST = 1;
const HOVER = 0.7;
const WRITE = 1.4;
const SLIDE = 1.5;
const STAY = 2.5;
const HOLD = 2.6;
const PULL = 1.8;
const QUIVER = 1.4;
const SETTLE = 0.2;

const second = () => performance.now() / 1000;
const ease = (value: number, goal: number, gap: number, time: number) => {
  const next = goal + (value - goal) * Math.exp(-gap / time);
  return Math.abs(next - goal) < 0.003 ? goal : next;
};
const tremor = (since: number): [number, number] => {
  if (since < 0 || since > QUIVER) return [0, 0];
  const value = Math.exp(-since * 4) * Math.sin(since * Math.PI * 2 * 9);
  return [value * 9, value * 7];
};

export class Player {
  stand: "title" | "film" | "close" = "title";
  page: "title" | "credits" = "title";
  now = -LEAD;
  progress = 0;
  written = 0;
  rise = 0;
  pointer: number | undefined;
  focused: () => Focus = () => undefined;
  picture?: Picture;
  sound?: Sound;
  readonly over = { go: false, turn: false };
  private readonly near = { go: 0, turn: 0 };
  private readonly clock = new Clock();
  private readonly sharp = new Sharp();
  private readonly pace = new Pace((real) => this.paint(real));
  private readonly slide = { from: 0, to: 0, since: -SLIDE };
  private at = 0;
  private lift = 0;
  private share = 1;
  private until = 0;
  private ended = Infinity;
  private trembled = -QUIVER;
  private eager = false;
  private again = false;
  private lost = false;
  private painted = 0;
  private resting = 0;
  private stuck = { time: 0, since: 0 };
  private drag?: { resume: boolean };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly calm: () => boolean,
    private readonly told: () => void,
  ) {}

  get ready() {
    return this.written >= 1;
  }

  get going() {
    return this.stand === "film" && (!!this.drag?.resume || !!this.sound?.moving);
  }

  get held() {
    return this.stand === "film" && this.rise > 0.4;
  }

  get pulling() {
    return second() - this.ended >= HOLD;
  }

  ask() {
    this.pace.ask();
  }

  async raise(song: ArrayBuffer, clips: ArrayBuffer, area: Area, told: (share: number) => void) {
    this.lost = false;
    const picture = (this.picture = new Picture(this.canvas, song, clips));
    this.fit(area);
    this.ask();
    for (const [index, name] of NAMES.entries()) {
      await this.pace.next();
      if (this.lost || this.picture !== picture) return;
      picture.build(name);
      if (index === 0) this.sharp.judge(picture.probe(8, picture.layout(1)), picture.probe(8, picture.layout(STEPS.at(-1)!)));
      told((index + 1) / (NAMES.length + 1));
      this.paint(second());
    }
    await this.pace.next();
    if (this.lost || this.picture !== picture) return;
    picture.warm();
    told(1);
    this.paint(second());
    this.ask();
  }

  lose() {
    this.lost = true;
  }

  fit(area: Area) {
    if (!this.picture || this.lost) return;
    this.picture.fit(area);
    if (this.picture.film.scenes.length === NAMES.length) this.picture.warm();
    this.sharp.pause();
    if (this.paint(second())) this.ask();
  }

  private paint(real: number, crisp = false) {
    clearTimeout(this.resting);
    const { picture, sharp } = this;
    if (!picture || this.lost || (this.stand !== "title" && picture.film.scenes.length < NAMES.length)) return false;
    const gap = Math.max(0, real - this.painted);
    this.painted = Math.max(this.painted, real);
    this.share = crisp ? 1 : sharp.scale;
    const busy = this[this.stand](picture, real, gap);
    this.told();
    if (!busy && !crisp && (sharp.level > 0 || !picture.warmed)) this.resting = window.setTimeout(() => this.rest(), SETTLE * 1000);
    return busy;
  }

  private rest() {
    if (this.pace.asked || !this.picture) return;
    if (this.ready) this.picture.warm();
    this.paint(second(), true);
  }

  private warmth(gap: number) {
    const { near, over } = this;
    const [go, turn] = [over.go ? 1 : 0, over.turn ? 1 : 0];
    near.go = ease(near.go, go, Math.min(gap, 0.1), 0.07);
    near.turn = ease(near.turn, turn, Math.min(gap, 0.1), 0.07);
    return near.go !== go || near.turn !== turn;
  }

  private title(picture: Picture, real: number, gap: number) {
    const { slide, near } = this;
    this.written = Math.min(this.progress, this.written + Math.min(gap, 0.034) / (this.calm() ? 0.2 : WRITE));
    this.lift = ease(this.lift, this.ready ? REST : 0, Math.min(gap, 0.1), 0.13);
    const u = this.calm() ? 1 : clamp((real - slide.since) / SLIDE);
    this.at = this.ready ? mix(slide.from, slide.to, smooth(0, 1, u)) : picture.sheet.left * (1 - this.written);
    const warming = this.warmth(gap);
    const shaken = real - this.trembled;
    picture.paper(picture.layout(this.share), { at: this.at, written: this.written, dive: 0, lift: this.lift, flex: tremor(shaken), played: false, alone: false, near, focus: this.focused() });
    if (!this.ready || this.lift !== REST) return true;
    if (this.eager) {
      this.start();
      return true;
    }
    if (u < 1 || warming || (shaken >= 0 && shaken < QUIVER)) return true;
    if (this.calm() || this.sharp.level > 0) return false;
    if (shaken > 0) this.trembled = real + 2.5 + ((real * 7.3) % 1) * 4;
    this.pace.askIn(this.trembled - real);
    return false;
  }

  private lead(picture: Picture) {
    const { slide, near } = this;
    const u = clamp((this.now + LEAD) / LEAD);
    const cut = this.calm() && u < 1;
    picture.paper(picture.layout(this.share), {
      at: cut ? slide.to : slide.to + DIVE * (3 * u * u - 2 * u ** 3) + picture.speed * LEAD * (u ** 3 - u * u),
      written: 1,
      dive: cut ? 0 : smooth(0.06, 1, u),
      lift: REST * (1 - clamp((u - 0.42) / 0.58) ** 2.4),
      played: false,
      alone: this.again,
      near,
    });
  }

  private film(picture: Picture, real: number, gap: number) {
    const { sound, clock, sharp, pace, near, pointer } = this;
    if (!sound) return false;
    const { song } = picture.film;
    const before = this.now;
    const moving = sound.moving && !this.drag;
    const shown = real + (sharp.half ? 2 : 1) / 60;
    if (moving) {
      this.now = clock.read(sound.time, second(), shown);
      sharp.aim(pace.goal);
      sharp.tick(gap, Math.floor(this.now / song.bar) !== Math.floor(before / song.bar));
      pace.half = sharp.half;
      this.revive(sound, real);
    } else clock.rest(shown);
    const over = moving || this.drag ? this.now : Math.max(this.now, sound.time);
    if (over >= song.seconds - 0.004) {
      this.finish();
      return this.close(picture);
    }
    const step = Math.min(gap, 0.1);
    const warming = this.warmth(gap);
    const wanted = real < this.until || !moving ? 1 : 0;
    this.rise = ease(this.rise, wanted, step, wanted ? 0.055 : 0.12);
    this.lift = this.now < 0 ? 0 : ease(this.lift, moving ? 0 : HOVER, step, moving ? 0.04 : 0.07);
    const layout = picture.layout(this.share);
    if (this.now < 0) this.lead(picture);
    else picture.play(layout, this.now, this.lift);
    if (this.rise > 0) picture.cover(layout, { rise: smooth(0, 1, this.rise), now: Math.max(0, this.now), playing: this.going, muted: sound.muted, near: near.go, pointer, focus: this.focused() });
    return moving || warming || this.rise !== wanted || (this.now >= 0 && this.lift !== HOVER);
  }

  private close(picture: Picture, real = second(), gap = 0) {
    const { near } = this;
    const since = real - this.ended;
    const gone = this.calm() ? Number(since >= HOLD) : clamp((since - HOLD) / PULL);
    const show = smooth(HOLD + PULL * 0.75, HOLD + PULL + 0.35, since);
    const warming = this.warmth(gap);
    picture.close(picture.layout(this.share), picture.film.song.seconds - 0.004, gone, { lift: mix(3.2, REST, show), show, near, focus: this.focused() });
    if (this.ended === Infinity) this.ended = second();
    if (since >= HOLD) return since < HOLD + PULL + 0.4 || warming;
    this.pace.askIn(this.ended + HOLD - second());
    return false;
  }

  private revive(sound: Sound, real: number) {
    if (sound.time !== this.stuck.time) this.stuck = { time: sound.time, since: real };
    else if (real - this.stuck.since > 3.5) {
      this.stuck.since = real;
      sound.revive().catch(() => {});
    }
  }

  private calmDown() {
    this.rise = this.until = 0;
    this.over.go = this.over.turn = false;
    this.pointer = this.drag = undefined;
  }

  private play() {
    this.sound?.play().catch((error: Error) => {
      if (error.name === "AbortError") return;
      if (this.now < 0) this.stand = this.again ? "close" : "title";
      this.ask();
    });
  }

  private finish() {
    this.stand = "close";
    this.page = "credits";
    this.ended = Infinity;
    this.calmDown();
    window.setTimeout(() => this.stand === "close" && this.sound?.rewind(), 1500);
    this.ask();
  }

  start() {
    const { sound, slide, clock } = this;
    if (!sound || !this.ready) {
      this.eager = true;
      return;
    }
    this.eager = false;
    this.again = this.stand === "close";
    if (this.again) slide.to = STRIP;
    slide.from = slide.to;
    this.stand = "film";
    this.now = -LEAD;
    this.calmDown();
    sound.rewind();
    clock.jump(this.now, second());
    clock.hint(this.now, second());
    this.stuck = { time: this.now, since: second() };
    this.play();
    this.ask();
  }

  toggle() {
    const { sound } = this;
    if (this.stand !== "film" || !sound) return this.start();
    if (sound.moving) sound.halt();
    else this.play();
    this.show();
  }

  show() {
    this.until = second() + STAY;
    this.ask();
  }

  hide() {
    this.until = 0;
    this.ask();
  }

  jump(sec: number) {
    const { sound, picture, clock } = this;
    if (!sound || !picture || this.stand === "title") return;
    const { seconds } = picture.film.song;
    const replay = this.stand === "close";
    this.stand = "film";
    this.now = clamp(sec, 0, seconds);
    clock.jump(this.now, second());
    if (this.now > seconds - 0.05) {
      sound.halt();
      return this.finish();
    }
    if (replay) sound.rewind();
    sound.seek(this.now);
    if (replay) this.play();
    this.show();
  }

  step(bars: number) {
    if (this.picture) this.jump((this.stand === "close" ? this.picture.film.song.seconds : this.now) + bars * this.picture.film.song.bar);
  }

  scrub(share: number) {
    const { sound, picture } = this;
    if (!sound || !picture) return;
    this.drag ??= { resume: sound.moving };
    sound.halt();
    this.now = share * (picture.film.song.seconds - 0.06);
    this.show();
  }

  get scrubbing() {
    return !!this.drag;
  }

  settle() {
    const resume = this.drag?.resume;
    this.drag = undefined;
    this.jump(this.now);
    if (resume && this.stand === "film") this.play();
  }

  skip() {
    this.ended = Math.min(this.ended, second() - HOLD);
    this.ask();
  }

  turn() {
    if (this.stand !== "title" || !this.ready) return;
    this.page = this.page === "title" ? "credits" : "title";
    this.slide.from = this.at;
    this.slide.to = this.page === "title" ? 0 : STRIP;
    this.slide.since = second();
    this.over.turn = false;
    this.ask();
  }

  mute() {
    if (!this.sound) return;
    this.sound.mute(!this.sound.muted);
    if (this.stand === "film") this.show();
  }
}
