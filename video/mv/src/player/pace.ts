import { clamp } from "../../stage/src/track.ts";

export class Pace {
  asked = 0;
  half = false;
  private readonly gaps: number[] = [];
  private every = 1;
  private turn = 0;
  private last = 0;
  private refresh = 1 / 60;
  private nap = 0;

  constructor(private readonly paint: (real: number) => boolean) {}

  get goal() {
    return clamp(this.refresh * this.every, 1 / 60, this.half ? 0.041 : 0.0205);
  }

  ask() {
    if (!this.asked) this.asked = requestAnimationFrame((stamp) => this.frame(stamp / 1000));
  }

  askIn(seconds: number) {
    clearTimeout(this.nap);
    this.nap = window.setTimeout(() => this.ask(), seconds * 1000);
  }

  next() {
    return new Promise<void>((done) => {
      const timer = setTimeout(done, 150);
      requestAnimationFrame(() => {
        clearTimeout(timer);
        setTimeout(done);
      });
    });
  }

  private frame(real: number) {
    this.asked = 0;
    this.measure(real - this.last);
    this.last = real;
    this.turn = (this.turn + 1) % this.every;
    this.ask();
    if (this.turn > 0 || this.paint(real)) return;
    cancelAnimationFrame(this.asked);
    this.asked = 0;
  }

  private measure(gap: number) {
    if (gap < 0.003 || gap > 0.1) return;
    this.gaps.push(gap);
    if (this.gaps.length > 50) this.gaps.shift();
    if (this.gaps.length < 12) return;
    this.refresh = [...this.gaps].sort((a, b) => a - b)[Math.floor(this.gaps.length * 0.2)]!;
    this.every = Math.max(1, Math.round(1 / this.refresh / 60 - 0.2)) * (this.half && this.refresh < 1 / 45 ? 2 : 1);
  }
}
