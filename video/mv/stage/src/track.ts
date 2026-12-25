export type Stroke = { x: number; y: number; lift?: boolean };
export type Writing = { from: number; to: number; path: Array<{ x: number; y: number; u: number }>; scale: number };

export class Track {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly plain: Float64Array;
  readonly count: number;
  readonly rate: number;
  readonly from: number;
  readonly to: number;

  constructor(
    from: number,
    to: number,
    speed: (sec: number) => number,
    rise: (sec: number, x: number) => number = () => 0,
    options: { rate?: number; start?: number; writings?: Writing[] } = {},
  ) {
    const { rate = 960, start = 0, writings = [] } = options;
    this.from = from;
    this.to = to;
    this.rate = rate;
    this.count = Math.ceil((to - from) * rate) + 2;
    this.xs = new Float64Array(this.count);
    this.ys = new Float64Array(this.count);
    this.plain = new Float64Array(this.count);
    let x = start;
    let base = start;
    let open: Writing | undefined;
    for (let index = 0; index < this.count; index++) {
      const sec = from + index / rate;
      const writing = writings.find((one) => sec >= one.from && sec < one.to);
      if (writing) {
        if (writing !== open) {
          open = writing;
          base = x;
        }
        const u = (sec - writing.from) / (writing.to - writing.from);
        const { path, scale } = writing;
        let low = 0;
        let high = path.length - 1;
        while (high - low > 1) {
          const mid = (low + high) >> 1;
          if (path[mid]!.u <= u) low = mid;
          else high = mid;
        }
        const a = path[low]!;
        const b = path[high]!;
        const f = Math.max(0, Math.min(1, (u - a.u) / Math.max(1e-9, b.u - a.u)));
        x = base + (a.x + (b.x - a.x) * f) * scale;
        this.xs[index] = x;
        this.plain[index] = rise(sec, x);
        this.ys[index] = this.plain[index]! + (a.y + (b.y - a.y) * f) * scale;
        continue;
      }
      if (open) {
        x = base + open.path.at(-1)!.x * open.scale;
        open = undefined;
      }
      this.xs[index] = x;
      this.plain[index] = rise(sec, x);
      this.ys[index] = this.plain[index]!;
      x += speed(sec) / rate;
    }
  }

  private read(list: Float64Array, sec: number) {
    const place = Math.max(0, Math.min(this.count - 1.001, (sec - this.from) * this.rate));
    const low = Math.floor(place);
    return list[low]! + (list[low + 1]! - list[low]!) * (place - low);
  }

  x(sec: number) {
    return this.read(this.xs, sec);
  }

  y(sec: number) {
    return this.read(this.ys, sec);
  }

  when(x: number) {
    let low = 0;
    let high = this.count - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (this.xs[mid]! <= x) low = mid;
      else high = mid;
    }
    const span = this.xs[high]! - this.xs[low]!;
    return this.from + (low + (span > 1e-9 ? Math.max(0, Math.min(1, (x - this.xs[low]!) / span)) : 0)) / this.rate;
  }

  ground(x: number) {
    return this.read(this.plain, this.when(x));
  }
}

export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
export const glide = (from: number, to: number, t: number) => Math.exp(mix(Math.log(from), Math.log(to), t));
