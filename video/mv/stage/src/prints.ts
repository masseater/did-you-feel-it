import { Trace } from "./trace.ts";

type Dot = [number, number, number];
type Edge = Array<[number, number, number]>;

const SOLE: Edge = [
  [0, 0.02, -0.02], [0.03, 0.078, -0.074], [0.09, 0.112, -0.106], [0.18, 0.12, -0.118], [0.29, 0.106, -0.12], [0.4, 0.088, -0.122], [0.5, 0.104, -0.14],
  [0.6, 0.142, -0.164], [0.7, 0.17, -0.178], [0.8, 0.168, -0.168], [0.89, 0.138, -0.134], [0.96, 0.088, -0.082], [1, 0.03, -0.012],
];

const edgesAt = (x: number): [number, number] => {
  const index = Math.max(1, SOLE.findIndex(([at]) => at >= x - 1e-9));
  const [a, b] = [SOLE[index - 1]!, SOLE[index]!];
  const t = (x - a[0]) / (b[0] - a[0]);
  const ease = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
  return [a[1] + (b[1] - a[1]) * ease, a[2] + (b[2] - a[2]) * ease];
};

const block = (from: number, to: number, wide: number, width: number): Dot[] => {
  const steps = 18;
  const inner: Dot[] = [];
  const outer: Dot[] = [];
  for (let step = 0; step <= steps; step++) {
    const x = from + ((to - from) * (1 - Math.cos((Math.PI * step) / steps))) / 2;
    const [a, b] = edgesAt(x);
    inner.push([x, a * wide, width]);
    outer.push([x, b * wide, width]);
  }
  return [...inner, ...outer.reverse(), inner[0]!];
};

const bars = (from: number, to: number, count: number, wide: number, width: number, bow: number): Dot[][] =>
  Array.from({ length: count }, (_, index) => {
    const x = from + ((to - from) * (index + 0.5)) / count;
    const [a, b] = edgesAt(Math.min(0.985, Math.max(0.015, x)));
    const [low, high] = [b * wide + 0.026, a * wide - 0.026];
    return Array.from({ length: 5 }, (_, step): Dot => {
      const u = step / 4;
      return [x + bow * (1 - (2 * u - 1) ** 2), low + (high - low) * u, width * (step === 0 || step === 4 ? 0.72 : 1)];
    });
  });

const zigzag = (from: number, to: number, count: number, wide: number, width: number): Dot[][] =>
  Array.from({ length: count }, (_, index) => {
    const x = from + ((to - from) * (index + 0.5)) / count;
    const [a, b] = edgesAt(x);
    const [low, high] = [b * wide + 0.03, a * wide - 0.03];
    return Array.from({ length: 7 }, (_, step): Dot => [x + (step % 2 ? 0.024 : -0.024), low + ((high - low) * step) / 6, width]);
  });

const KINDS = {
  shoe: [block(0, 0.32, 1, 0.024), ...bars(0.035, 0.3, 4, 1, 0.034, -0.012), block(0.41, 1, 1, 0.024), ...bars(0.44, 0.965, 8, 1, 0.034, 0.02)],
  small: [block(0, 0.34, 1.16, 0.03), ...zigzag(0.03, 0.33, 2, 1.16, 0.03), block(0.42, 1, 1.16, 0.03), ...zigzag(0.46, 0.94, 4, 1.16, 0.03)],
  heeled: [block(0.5, 1, 0.84, 0.026), ...bars(0.53, 0.95, 5, 0.84, 0.022, 0.01), [[0.02, -0.01, 0.09], [0.1, 0.01, 0.09]]],
  bare: [
    [[0.12, -0.02, 0.17], [0.16, 0.02, 0.18]],
    [[0.28, -0.085, 0.07], [0.42, -0.105, 0.075], [0.54, -0.1, 0.09]],
    [[0.62, -0.09, 0.12], [0.66, 0, 0.13], [0.7, 0.08, 0.13]],
    [[0.88, 0.1, 0.085], [0.95, 0.098, 0.08]],
    [[0.9, 0.022, 0.05], [0.94, 0.02, 0.046]],
    [[0.875, -0.036, 0.044], [0.91, -0.04, 0.042]],
    [[0.84, -0.085, 0.04], [0.87, -0.09, 0.038]],
    [[0.79, -0.128, 0.036], [0.815, -0.133, 0.034]],
  ],
  paw: [
    [[0.13, -0.17, 0.22], [0.1, 0, 0.26], [0.13, 0.17, 0.22]],
    [[0.27, -0.09, 0.24], [0.31, 0, 0.26], [0.27, 0.09, 0.24]],
    [[0.44, -0.33, 0.17], [0.58, -0.36, 0.15]],
    [[0.44, 0.33, 0.17], [0.58, 0.36, 0.15]],
    [[0.62, -0.13, 0.18], [0.79, -0.14, 0.15]],
    [[0.62, 0.13, 0.18], [0.79, 0.14, 0.15]],
    [[0.94, -0.13, 0.055], [1, -0.13, 0.04]],
    [[0.94, 0.13, 0.055], [1, 0.13, 0.04]],
  ],
  bird: [
    [[0, 0.02, 0.05], [0.3, 0, 0.085]],
    [[0.3, 0, 0.09], [0.66, 0.01, 0.075], [1, 0, 0.05]],
    [[0.3, 0, 0.085], [0.6, 0.2, 0.07], [0.86, 0.4, 0.045]],
    [[0.3, 0, 0.085], [0.6, -0.19, 0.07], [0.84, -0.41, 0.045]],
  ],
  cane: [[[0.2, 0, 0.3], [0.5, 0.3, 0.3], [0.8, 0, 0.3], [0.5, -0.3, 0.3], [0.2, 0, 0.3]]],
  blot: [[[0.1, 0, 0.21], [0.24, 0, 0.2]], [[0.52, -0.02, 0.24], [0.7, -0.005, 0.32], [0.86, 0.01, 0.26]]],
} satisfies Record<string, Dot[][]>;

const FILLS: Partial<Record<keyof typeof KINDS, Dot[][]>> = {
  shoe: [[[0.1, 0, 0.2], [0.23, 0, 0.21]], [[0.53, -0.018, 0.22], [0.68, -0.004, 0.31], [0.84, 0, 0.27]]],
  small: [[[0.1, 0, 0.23], [0.24, 0, 0.24]], [[0.54, -0.02, 0.25], [0.68, -0.004, 0.36], [0.84, 0, 0.31]]],
  heeled: [[[0.6, -0.018, 0.18], [0.72, -0.004, 0.26], [0.85, 0, 0.22]]],
};

export type Sole = keyof typeof KINDS;

export type Press = { sec: number; x: number; y: number; long: number; turn?: number; side?: 1 | -1; weight?: number; roll?: number; grains?: number };

export class Prints {
  private readonly strokes: Array<{ birth: number; dots: Dot[] }> = [];
  private readonly bodies: Array<{ birth: number; dots: Dot[] }> = [];
  private dice = 5;

  private roll() {
    this.dice = (this.dice * 16807) % 2147483647;
    return this.dice / 2147483647;
  }

  line(dots: Dot[], birth: number) {
    this.strokes.push({ birth, dots });
    return this;
  }

  press(kind: Sole, { sec, x, y, long, turn = 0, side = 1, weight = 1, roll = 0.035, grains = 0 }: Press) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const place = (px: number, py: number): [number, number] => {
      const [u, v] = [(px - 0.5) * long, py * side * long];
      return [x + u * c - v * s, y + u * s + v * c];
    };
    for (const [list, strokes] of [[this.strokes, KINDS[kind] as Dot[][]], [this.bodies, FILLS[kind] ?? []]] as const)
      for (const stroke of strokes) {
        const first = Math.min(...stroke.map((dot) => dot[0]));
        list.push({ birth: sec + first * roll, dots: stroke.map(([px, py, w]): Dot => [...place(px, py), w * long * (list === this.bodies ? 1 : weight)]) });
      }
    for (let index = 0; index < grains; index++) {
      const at = this.roll() * Math.PI * 2;
      const far = 0.42 + this.roll() * 0.5;
      const spot = place(0.42 + Math.cos(at) * far, Math.sin(at) * far * 0.62);
      const size = (0.011 + this.roll() ** 3 * 0.03) * long;
      this.line([[spot[0], spot[1], size], [spot[0] + size * 0.6, spot[1] - size * 0.4, size]], sec + roll + this.roll() * 0.09);
    }
    return this;
  }

  trace() {
    return this.laid(this.strokes);
  }

  fill() {
    return this.laid(this.bodies);
  }

  private laid(strokes: Array<{ birth: number; dots: Dot[] }>) {
    const trace = new Trace();
    for (const { birth, dots } of strokes.sort((a, b) => a.birth - b.birth)) {
      for (const [x, y, w] of dots) trace.add(x, y, w, birth);
      trace.lift();
    }
    return trace;
  }
}
