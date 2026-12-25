import { clamp } from "../../stage/src/track.ts";

export const STEPS = [1, 0.85, 0.72, 0.6, 0.5, 0.42, 0.35];
const LAST = STEPS.length - 1;
const LATE = 1.45;

export class Sharp {
  level = 0;
  private goal = 1 / 60;
  private gaps: number[] = [];
  private span = 0;
  private skip = 0;
  private calm = 0;
  private patience = 8;
  private blocked = 0;
  private block = 40;
  private raised = false;
  private trial?: { from: number; before: number };

  get scale() {
    return STEPS[this.level]!;
  }

  aim(goal: number) {
    this.goal = goal;
  }

  judge(cost: number) {
    const whole = cost / this.scale ** 2;
    const found = STEPS.findIndex((step) => whole * step * step < this.goal * 0.7);
    return this.move(found < 0 ? LAST : found);
  }

  pause() {
    this.gaps = [];
    this.span = 0;
    this.skip = 3;
  }

  private move(level: number) {
    const next = clamp(level, 0, LAST);
    this.pause();
    this.calm = 0;
    if (next === this.level) return false;
    this.level = next;
    return true;
  }

  tick(gap: number, calmMoment: boolean): boolean {
    if (gap > 0.6) {
      this.pause();
      return false;
    }
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    this.gaps.push(gap);
    this.span += gap;
    while (this.gaps.length > 40) this.span -= this.gaps.shift()!;
    this.calm += gap;
    this.blocked = Math.max(0, this.blocked - gap);
    if (this.span < 0.5 || this.gaps.length < 7) return false;
    const late = this.gaps.filter((one) => one > this.goal * LATE).length / this.gaps.length;
    if (late > 0.3) return this.blocked > 0 ? false : this.lower();
    if (late > 0.06) this.calm = 0;
    if (this.calm > 3) {
      this.trial = undefined;
      this.raised = false;
    }
    if (this.calm < this.patience || !calmMoment || this.level === 0) return false;
    this.raised = true;
    return this.move(this.level - 1);
  }

  private lower() {
    const middle = [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 1]!;
    if (this.raised) this.patience = Math.min(300, this.patience * 2.5);
    this.raised = false;
    if (this.trial && this.scale / STEPS[this.trial.from]! < 0.75 && middle > this.trial.before * 0.88) {
      const { from } = this.trial;
      this.trial = undefined;
      this.blocked = this.block;
      this.block *= 2;
      return this.move(from);
    }
    if (this.level === LAST) return false;
    this.trial ??= { from: this.level, before: middle };
    const want = this.scale * Math.sqrt(this.goal / middle) * 0.97;
    const fit = STEPS.findIndex((step) => step <= want);
    return this.move(clamp(fit < 0 ? LAST : fit, this.level + 1, this.level + 2));
  }
}
