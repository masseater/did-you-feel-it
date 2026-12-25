import { clamp } from "../../stage/src/track.ts";

export const STEPS = [1, 0.85, 0.72, 0.6, 0.5, 0.42, 0.35];
const LAST = STEPS.length - 1;
const LATE = 1.45;

export class Sharp {
  level = 0;
  half = false;
  private goal = 1 / 60;
  private gaps: number[] = [];
  private span = 0;
  private skip = 0;
  private calm = 0;
  private strain = 0;
  private patience = 8;
  private blocked = 0;
  private block = 40;
  private raised = false;
  private bound = false;
  private trial?: { from: number; before: number };

  get scale() {
    return STEPS[this.level]!;
  }

  aim(goal: number) {
    this.goal = goal;
  }

  judge(full: number, least = full * STEPS[LAST]! ** 2) {
    const low = STEPS[LAST]! ** 2;
    const rise = Math.max(0, full - least) / (1 - low);
    const found = STEPS.findIndex((step) => least + rise * (step * step - low) < this.goal * 0.7);
    return this.move(found >= 0 ? found : least > full * 0.75 ? 0 : LAST);
  }

  pause() {
    this.gaps = [];
    this.span = this.strain = 0;
    this.skip = 3;
  }

  private move(level: number, half = this.half) {
    this.pause();
    this.calm = 0;
    if (level === this.level && half === this.half) return false;
    this.level = level;
    this.half = half;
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
    this.strain = late > 0.1 ? this.strain + gap : 0;
    if (late > 0.3 || this.strain > 2) return this.blocked > 0 ? false : this.lower();
    if (late > 0.06) this.calm = 0;
    if (this.calm > 3) {
      this.trial = undefined;
      this.raised = false;
    }
    if (this.calm < this.patience || !calmMoment || (this.level === 0 && !this.half)) return false;
    this.raised = true;
    return this.level > 0 ? this.move(this.level - 1) : this.move(0, false);
  }

  private get usual() {
    const sorted = [...this.gaps].sort((a, b) => a - b);
    const kept = sorted.slice(Math.floor(sorted.length / 10), Math.ceil(sorted.length * 0.9));
    return kept.reduce((sum, gap) => sum + gap, 0) / kept.length;
  }

  private lower() {
    const { trial, half, usual } = this;
    if (this.raised) this.patience = Math.min(300, this.patience * 2.5);
    this.raised = false;
    const useless = !!trial && this.scale / STEPS[trial.from]! < 0.75 && usual > trial.before * 0.88;
    if (useless || (this.bound && !half)) {
      this.trial = undefined;
      this.bound = true;
      if (half) {
        this.blocked = this.block;
        this.block *= 2;
      }
      return this.move(trial?.from ?? this.level, true);
    }
    if (this.level === LAST) return !half && this.move(LAST, true);
    this.trial ??= { from: this.level, before: usual };
    const want = this.scale * Math.sqrt(this.goal / usual) * 0.97;
    const fit = STEPS.findIndex((step) => step <= want);
    return this.move(clamp(fit < 0 ? LAST : fit, this.level + 1, Math.min(LAST, this.level + 2)));
  }
}
