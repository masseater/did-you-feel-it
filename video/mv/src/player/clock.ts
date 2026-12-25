import { clamp } from "../../stage/src/track.ts";

const KEEP = 1.5;
const STALL = 0.4;
const LEAP = 0.25;

export class Clock {
  private gaps: Array<{ at: number; gap: number }> = [];
  private raw = 0;
  private fresh = 0;
  private stamp = 0;
  private shown = 0;

  get time() {
    return this.shown;
  }

  jump(time: number, stamp: number) {
    this.gaps = [];
    this.raw = time;
    this.fresh = stamp;
    this.stamp = stamp;
    this.shown = time;
  }

  hint(time: number, now: number) {
    if (this.gaps.length === 0) this.gaps.push({ at: now, gap: time - now });
    this.fresh = now;
  }

  rest(stamp: number) {
    this.gaps = [];
    this.fresh = stamp;
    this.stamp = stamp;
    return this.shown;
  }

  read(raw: number, now: number, stamp: number) {
    const since = Math.max(0, stamp - this.stamp);
    this.stamp = stamp;
    if (Math.abs(raw - this.raw) > 1e-3) {
      this.raw = raw;
      this.fresh = now;
      this.gaps.push({ at: now, gap: raw - now });
      while (this.gaps.length > 1 && now - this.gaps[0]!.at > KEEP) this.gaps.shift();
    } else if (now - this.fresh > STALL) this.gaps = [];
    if (this.gaps.length === 0) return this.shown;
    const gaps = this.gaps.map((one) => one.gap).sort((a, b) => a - b);
    const aim = stamp + gaps[Math.floor((gaps.length - 1) * 0.8)]!;
    const miss = aim - (this.shown + since);
    if (since > LEAP || miss > LEAP) this.shown = Math.max(this.shown, aim);
    else if (miss > -LEAP) this.shown += since + clamp(miss * Math.min(1, since * 4), -since * 0.35, since * 0.35);
    return this.shown;
  }
}
