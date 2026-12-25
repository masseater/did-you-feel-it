import { clamp, glide, mix, smooth } from "../../mv/stage/src/track.ts";
import type { Closing } from "./closing.ts";
import { tonics, type Row, type Score } from "./score.ts";
import { BASE, baseOf, FOOT, MARGIN, TOP, WIDE, type Path } from "./sheet.ts";

export type Layout = { w: number; h: number; tall: boolean; unit: number };

export const layoutOf = (w: number, h: number): Layout => {
  const tall = h > w * 1.02;
  return { w, h, tall, unit: tall ? w / 1080 : Math.min(w / 1920, h / 1080) };
};

export type Shot = { tip: [number, number]; at: [number, number]; zoom: number; drum: number; turn: number; lean: number; flat: boolean; over: boolean; endless?: true; pen?: { lift?: number; show?: number; flex?: [number, number] } };

type Frame = [zoom: number, x: number, y: number];
type When = number | "title" | "knock" | "half";
type Cut = { when: When; wide: Frame; tall: Frame; over?: true; drum?: number };

export const DRUM = 2100;
export const REACH = 5;

const CLOSE: Omit<Cut, "when"> = { wide: [1.34, 0.7, 0.2], tall: [1.9, 0.8, 0.27] };

const high = (line: number, low: number) => low + 0.15 * 0.62 ** line;
const afar = (line: number): Cut => ({ when: "knock", wide: [0.36, 0.5, 0.25], tall: [0.27, 0.5, high(line - 1, 0.3)] });
const title = (line: number): Cut => ({ when: "title", wide: [0.86 * 0.905 ** line, 0.77, 0.235], tall: [0.52 * 0.93 ** line, 0.8, high(line, 0.27)] });

export const CUTS: Cut[][] = [
  [
    title(0),
    { when: "knock", wide: [4.6, 0.52, 0.44], tall: [3.4, 0.52, 0.42] },
    { when: 0, ...CLOSE },
    { when: 16, wide: [0.95, 0.66, 0.235], tall: [0.95, 0.76, 0.33] },
    { when: 32, wide: [2.8, 0.84, 0.32], tall: [2.3, 0.86, 0.34] },
    { when: 48, wide: [0.7, 0.66, 0.235], tall: [0.62, 0.74, 0.42] },
  ],
  [
    title(1),
    afar(1),
    { when: 0, ...CLOSE },
    { when: 4, wide: [1.2, 0.8, 0.235], tall: [1.2, 0.86, 0.27] },
    { when: 32, wide: [2.1, 0.84, -0.16], tall: [2.1, 0.88, 0.14] },
    { when: 48, wide: [0.62, 0.66, 0.235], tall: [0.56, 0.74, 0.35] },
  ],
  [
    title(2),
    afar(2),
    { when: 0, ...CLOSE },
    { when: 10, wide: [2.7, 0.82, 0.34], tall: [2.3, 0.86, 0.36] },
    { when: 26, wide: [1.05, 0.72, 0.235], tall: [1.05, 0.8, 0.27] },
    { when: 42, wide: [0.56, 0.66, 0.235], tall: [0.5, 0.72, 0.31] },
  ],
  [
    title(3),
    afar(3),
    { when: 0, wide: [2, 0.74, 0.32], tall: [1.3, 0.92, 0.33] },
    { when: 10, wide: [1.25, 0.76, 0.235], tall: [1.6, 0.88, 0.3] },
    { when: 32, wide: [0.66, 0.7, 0.235], tall: [0.5, 0.76, 0.27] },
  ],
  [
    title(4),
    afar(4),
    { when: 0, wide: CLOSE.wide, tall: [1.62, 0.84, 0.27] },
    { when: 6, wide: [0.95, 0.74, 0.235], tall: [0.95, 0.82, 0.27] },
    { when: 26, wide: [1.5, 0.85, -0.01], tall: [1.4, 0.9, 0.2] },
    { when: 35, wide: [0.5, 0.66, 0.235], tall: [0.44, 0.72, 0.27] },
  ],
  [
    title(5),
    afar(5),
    { when: 0, wide: CLOSE.wide, tall: [1.3, 0.86, 0.27] },
    { when: 8, wide: [0.7, 0.72, 0.28], tall: [0.66, 0.8, 0.3] },
    { when: 30, wide: [0.42, 0.62, 0.3], tall: [0.36, 0.68, 0.3] },
  ],
  [
    { ...title(6), wide: [0.86 * 0.905 ** 6, 0.77, 0.46], tall: [0.52 * 0.93 ** 6, 0.8, 0.42] },
    { when: "knock", wide: [0.36, 0.5, 0.4], tall: [0.27, 0.5, 0.4] },
    { when: 0, wide: [1.38, 0.7, 0.775], tall: [1.18, 0.86, 0.73], over: true },
    { when: 6, wide: [0.8, 0.74, 0.7], tall: [0.9, 0.84, 0.68], over: true },
    { when: 16, wide: [0.46, 0.62, 0.62], tall: [0.44, 0.72, 0.6], over: true },
  ],
  [
    title(7),
    { when: 0, ...CLOSE },
    { when: 4, wide: [1, 0.72, 0.235], tall: [1, 0.8, 0.27] },
    { when: 20, wide: [2, 0.84, -0.12], tall: [2, 0.88, 0.12] },
    { when: 32, wide: [0.44, 0.64, 0.25], tall: [0.36, 0.7, 0.27] },
  ],
  [
    title(8),
    { when: "half", wide: [2.6, 0.62, 0.4], tall: [2.3, 0.66, 0.4] },
    afar(8),
    { when: 0, wide: CLOSE.wide, tall: [1.18, 0.86, 0.27] },
    { when: 6, wide: [0.9, 0.74, 0.235], tall: [0.9, 0.82, 0.27] },
    { when: 22, wide: [0.4, 0.62, 0.25], tall: [0.34, 0.68, 0.27] },
  ],
  [
    title(9),
    { when: 0, wide: [1.3, 0.7, 0.12], tall: [1.8, 0.8, 0.23] },
    { when: 4, wide: [2.5, 0.82, 0.34], tall: [2.2, 0.86, 0.36] },
    { when: 20, wide: [0.85, 0.7, 0.235], tall: [0.85, 0.78, 0.27] },
    { when: 42, wide: [0.38, 0.6, 0.25], tall: [0.32, 0.66, 0.27] },
  ],
  [
    title(10),
    { when: 0, wide: CLOSE.wide, tall: [1.65, 0.84, 0.27] },
    { when: 4, wide: [1.12, 0.72, 0.235], tall: [1.1, 0.84, 0.27] },
    { when: 20, wide: [0.36, 0.58, 0.25], tall: [0.3, 0.64, 0.27] },
  ],
];

const PILE: { wide: [Frame, Frame]; tall: [Frame, Frame] } = { wide: [[0.72, 0.77, 0.235], [0.36, 0.82, 0.27]], tall: [[0.5, 0.88, 0.27], [0.25, 0.94, 0.34]] };
const HEARD: Cut[] = [
  { when: 0, wide: [0.56, 1.3, 0.3], tall: [0.33, 1.336, 0.38], drum: 5200 },
  { when: 10, wide: CLOSE.wide, tall: [1.36, 0.86, 0.27] },
  { when: 28, wide: [0.85, 0.7, 0.235], tall: [0.85, 0.78, 0.27] },
  { when: 48, wide: [0.36, 0.6, 0.25], tall: [0.3, 0.66, 0.3] },
];

export const turnOf = (tip: number, w: number, drum: number, zoom: number) => Math.asin(clamp((tip - w / 2) / (drum * zoom), -0.6, 0.6));

const timeOf = (row: Row, when: When) => (when === "title" ? row.from : when === "knock" ? row.knock : when === "half" ? (row.from + row.knock) / 2 : row.drop + row.step * when);

export class Camera {
  private readonly piled: number[];

  constructor(
    private readonly score: Score,
    private readonly path: Path,
    private readonly closing: Closing,
  ) {
    this.piled = tonics(score);
  }

  get cutTimes() {
    const { score, closing } = this;
    return [...score.rows.flatMap((row, line) => (line < score.rows.length - 1 ? CUTS[line]! : HEARD).map((cut) => timeOf(row, cut.when))), closing.asked - 0.55];
  }

  shot(now: number, layout: Layout): Shot {
    const { path, closing } = this;
    if (now >= closing.asked - 0.55) return this.ending(now, layout);
    return this.rolling(now, Math.min(path.lineOf(now), this.score.rows.length - 1), layout);
  }

  private frame(now: number, line: number, tall: boolean): { frame: Frame; over: boolean; drum: number } {
    const row = this.score.rows[line]!;
    const final = line === this.score.rows.length - 1;
    const cuts = final ? HEARD : CUTS[line]!;
    let found: Cut | undefined;
    for (const cut of cuts) if (now >= timeOf(row, cut.when) - 1e-4) found = cut;
    if (final && !found) {
      const [a, b] = tall ? PILE.tall : PILE.wide;
      const { piled } = this;
      const u = piled.reduce((sum, sec) => sum + smooth(sec - 0.02, sec + 0.13, now), 0) / Math.max(1, piled.length);
      return { frame: [glide(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)], over: false, drum: mix(DRUM, 4400, u) };
    }
    const cut = found ?? cuts[0]!;
    return { frame: tall ? cut.tall : cut.wide, over: cut.over ?? false, drum: cut.drum ?? DRUM };
  }

  private level(line: number) {
    return baseOf(line) + (line === 6 ? this.path.rise(this.score.rows[6]!.from + 0.01) : 0);
  }

  private rolling(now: number, line: number, layout: Layout): Shot {
    const { score, path } = this;
    const { w, h, tall, unit } = layout;
    const row = score.rows[line]!;
    const spot = path.spot(now);
    let { frame, over, drum } = this.frame(now, line, tall);
    let y = spot.y;
    if (line === 0 && now < row.from) frame = tall ? [1.75, 0.72, 0.4] : [2.5, 0.6, 0.4];
    if (line && now < row.from) {
      const enter = path.leave(line - 1);
      const t = smooth(enter, row.from, now);
      const last = this.frame(enter - 0.001, line - 1, tall);
      if (!last.over) frame = [glide(last.frame[0], frame[0], t), mix(last.frame[1], frame[1], t), mix(last.frame[2], frame[2], t)];
      y = mix(this.level(line - 1), this.level(line), t);
    }
    const zoom = frame[0] * unit;
    const tip: [number, number] = [w * frame[1], h * frame[2]];
    return { tip, at: [spot.x, y], zoom, drum, turn: turnOf(tip[0], w, drum, zoom), lean: mix(0.02, 0.09, line / 11), flat: false, over };
  }

  private ending(now: number, { w, h, tall, unit }: Layout): Shot {
    const { closing } = this;
    const near = (tall ? 0.172 : 0.272) * unit;
    const fit = Math.min((w * 0.985) / (WIDE + 2 * MARGIN), (h * 0.965) / (TOP - FOOT + 2 * MARGIN));
    const zoom = glide(near, fit, smooth(closing.sea + 0.1, closing.sea + 1.9, now));
    const pen = closing.pen(now);
    const here = [(MARGIN + (tall ? 60 : 330)) * near, h * (tall ? 0.15 : 0.25) - BASE * near] as const;
    const there = [w / 2 - (WIDE / 2) * fit, h / 2 - ((TOP + FOOT) / 2) * fit] as const;
    const from = ([0, 1] as const).map((axis) => {
      const pin = (there[axis] - here[axis]) / (near - fit);
      return here[axis] + pin * (near - zoom);
    });
    return {
      tip: [from[0]! + pen.x * zoom, from[1]! + pen.y * zoom],
      at: [pen.x, pen.y],
      zoom,
      drum: 0,
      turn: 0,
      lean: 0,
      flat: true,
      over: false,
      pen: { lift: pen.up, show: 1 - smooth(closing.still + 0.1, closing.still + 0.45, now) },
    };
  }
}

