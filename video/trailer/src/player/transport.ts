import { Clock } from "../../../mv/src/player/clock.ts";
import { LEAD } from "../../../mv/src/player/lead.ts";
import type { Sound } from "../../../mv/src/player/sound.ts";
import { clamp } from "../../../mv/stage/src/track.ts";

const HOVER = 0.7;
const STAY = 2.5;
const STUCK = 3.5;
const AHEAD = 1 / 60;
const END = 0.004;

export const second = () => performance.now() / 1000;

export const ease = (value: number, goal: number, gap: number, time: number) => {
  const next = goal + (value - goal) * Math.exp(-gap / time);
  return Math.abs(next - goal) < 0.003 ? goal : next;
};

export type Length = { seconds: number; step: number };
export type Voice = Pick<Sound, "time" | "moving" | "muted" | "play" | "halt" | "seek" | "rewind" | "mute" | "revive">;

export class Transport {
  now = -LEAD;
  rise = 0;
  lift = 0;
  near = 0;
  over = false;
  pointer: number | undefined;
  sound?: Voice;
  long: Length = { seconds: 1, step: 1 };
  private readonly clock = new Clock();
  private until = 0;
  private stuck = { time: 0, since: 0 };
  private drag?: { resume: boolean };

  constructor(
    private readonly ask: () => void,
    private readonly refused: () => void,
  ) {}

  get moving() {
    return !!this.sound?.moving && !this.drag;
  }

  get going() {
    return !!this.drag?.resume || !!this.sound?.moving;
  }

  get held() {
    return this.rise > 0.4;
  }

  get scrubbing() {
    return !!this.drag;
  }

  get ended() {
    const { sound, now, long } = this;
    return !!sound && (this.moving || this.drag ? now : Math.max(now, sound.time)) >= long.seconds - END;
  }

  tick(real: number, gap: number) {
    const { sound, clock } = this;
    if (!sound) return false;
    const { moving } = this;
    if (moving) {
      this.now = clock.read(sound.time, second(), real + AHEAD);
      this.revive(sound, real);
    } else clock.rest(real + AHEAD);
    const step = Math.min(gap, 0.1);
    const near = this.over ? 1 : 0;
    const rise = real < this.until || !moving ? 1 : 0;
    this.near = ease(this.near, near, step, 0.07);
    this.rise = ease(this.rise, rise, step, rise ? 0.055 : 0.12);
    this.lift = this.now < 0 ? 0 : ease(this.lift, moving ? 0 : HOVER, step, moving ? 0.04 : 0.07);
    return moving || this.near !== near || this.rise !== rise || (this.now >= 0 && this.lift !== HOVER);
  }

  private revive(sound: Voice, real: number) {
    if (sound.time !== this.stuck.time) this.stuck = { time: sound.time, since: real };
    else if (real - this.stuck.since > STUCK) {
      this.stuck.since = real;
      sound.revive().catch(() => {});
    }
  }

  clear() {
    this.rise = this.until = 0;
    this.over = false;
    this.pointer = this.drag = undefined;
  }

  play() {
    this.sound?.play().catch((error: Error) => {
      if (error.name === "AbortError") return;
      this.refused();
      this.ask();
    });
  }

  cue(at: number) {
    this.now = at;
    this.lift = 0;
    this.clear();
    this.clock.jump(at, second());
    this.stuck = { time: at, since: second() };
  }

  start() {
    const { sound, clock } = this;
    if (!sound) return;
    this.cue(-LEAD);
    sound.rewind();
    clock.hint(this.now, second());
    this.play();
    this.ask();
  }

  toggle() {
    if (this.sound?.moving) this.sound.halt();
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
    const { sound, clock, long } = this;
    if (!sound) return;
    this.now = clamp(sec, 0, long.seconds);
    clock.jump(this.now, second());
    if (this.now > long.seconds - 0.05) sound.halt();
    sound.seek(this.now);
    this.show();
  }

  step(count: number) {
    this.jump(this.now + count * this.long.step);
  }

  scrub(share: number) {
    const { sound } = this;
    if (!sound) return;
    this.drag ??= { resume: sound.moving };
    sound.halt();
    this.now = share * (this.long.seconds - 0.06);
    this.show();
  }

  settle() {
    const resume = this.drag?.resume;
    this.drag = undefined;
    this.jump(this.now);
    if (resume && !this.ended) this.play();
  }

  mute() {
    if (!this.sound) return;
    this.sound.mute(!this.sound.muted);
    this.show();
  }
}
