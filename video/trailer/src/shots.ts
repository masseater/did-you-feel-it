import { clamp, glide, mix, smooth } from "../../mv/stage/src/track.ts";
import { project, type View } from "../../mv/stage/src/view.ts";
import type { Chorus } from "./chorus.ts";
import type { Closing } from "./closing.ts";
import type { Nib } from "./pen.ts";
import { ANSWERS, pileOf } from "./rows.ts";
import type { Score } from "./score.ts";
import { BASE, baseOf, DROP, FOOT, HEAD, LEFT, MARGIN, TOP, WIDE, type Path } from "./sheet.ts";

export type Layout = { w: number; h: number; tall: boolean; unit: number };

export const layoutOf = (w: number, h: number): Layout => {
  const tall = h > w * 1.02;
  return { w, h, tall, unit: tall ? w / 1080 : Math.min(w / 1920, h / 1080) };
};

export type Shot = { tip: [number, number]; at: [number, number]; zoom: number; drum: number; turn: number; lean: number; flat: boolean; over: boolean; sway?: number; endless?: true; sheet?: { wide?: number; foot?: number }; pen?: { lift?: number; show?: number; flex?: [number, number] } };

type Frame = [zoom: number, x: number, y: number];
type When = number | "title" | "knock" | "half" | { word: number } | { hit: string; after: number };
type Cut = { when: When; wide: Frame; tall: Frame; page?: Frame; left?: number; whole?: { wide?: number; tall?: number }; over?: true; drum?: number; of?: [from: number, to: number] };

export const DRUM = 2100;
export const REACH = 5;
const HORIZON = Math.acos(1 / REACH);
const NEAR = REACH / (REACH - 1);

const LATER = 1140;
const MOST = 0.9;
const BROW = 590;

const CLOSE: Omit<Cut, "when"> = { wide: [1.34, 0.7, 0.2], tall: [1.9, 0.8, 0.27] };

const high = (line: number, low: number) => low + 0.15 * 0.62 ** line;
const afar = (line: number): Cut => ({ when: "knock", left: LATER, wide: [0.36, MOST, 0.25], tall: [0.27, MOST, high(line - 1, 0.3)] });
const TITLE_WIDE = [0.86, 0.576, 0.56, 0.544, 0.528, 0.512, 0.368, 0.368, 0.36, 0.352, 0.344, 0.276];
const TITLE_TALL = [0.52, 0.484, 0.45, 0.418, 0.368, 0.36, 0.332, 0.3, 0.292, 0.26, 0.254, 0.228];
const WHOLE_WIDE = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3];
const WHOLE_TALL = [0, 0, 0, 0, 4, 4, 4, 5, 5, 6, 6, 7];
const title = (line: number): Cut => ({
  when: "title",
  wide: [TITLE_WIDE[line]!, 0.77, 0.235],
  tall: [TITLE_TALL[line]!, 0.8, high(line, 0.27)],
  whole: { ...(WHOLE_WIDE[line] ? { wide: line - WHOLE_WIDE[line]! } : {}), ...(WHOLE_TALL[line] ? { tall: line - WHOLE_TALL[line]! } : {}) },
});
const after = (when: When, wide: [number, number], tall: [number, number]): Cut => ({ when, left: LATER, wide: [wide[0], MOST, wide[1]], tall: [tall[0], MOST, tall[1]] });

export const CUTS: Cut[][] = [
  [
    title(0),
    after({ hit: "pads", after: 0.5 }, [1.45, 0.4], [1.05, 0.38]),
    { when: "knock", wide: [4.6, 0.52, 0.44], tall: [3.4, 0.52, 0.42] },
    { when: 0, ...CLOSE },
    { when: 16, wide: [0.95, 0.66, 0.235], tall: [0.95, 0.76, 0.33] },
    { when: 32, wide: [2.8, 0.84, 0.32], tall: [2.1, 0.86, 0.4], page: [2.3, 0.86, 0.34] },
    { when: 48, wide: [0.7, 0.8, 0.235], tall: [0.62, 0.84, 0.42] },
  ],
  [
    title(1),
    after({ hit: "kick", after: 0.6 }, [3, 0.42], [2.2, 0.4]),
    after("knock", [0.57, 0.27], [0.34, 0.36]),
    { when: 0, ...CLOSE },
    { when: 4, wide: [1.2, 0.8, 0.235], tall: [1.2, 0.86, 0.27] },
    { when: 32, wide: [2.1, 0.84, -0.16], tall: [2.1, 0.88, 0.14] },
    { when: 48, wide: [0.62, 0.8, 0.235], tall: [0.56, 0.84, 0.35] },
  ],
  [
    title(2),
    after({ word: 2 }, [1.2, 0.32], [0.86, 0.3]),
    after({ word: 5 }, [0.88, 0.3], [0.62, 0.31]),
    afar(2),
    { when: 0, ...CLOSE },
    { when: 10, wide: [2.7, 0.82, 0.34], tall: [1.2, 0.86, 0.3], page: [2.3, 0.86, 0.36] },
    { when: 26, wide: [1.05, 0.72, 0.235], tall: [0.78, 0.8, 0.3], page: [1.05, 0.8, 0.27] },
    { when: 42, wide: [0.56, 0.8, 0.235], tall: [0.5, 0.84, 0.31] },
  ],
  [
    title(3),
    after({ word: 0 }, [1.12, 0.32], [0.84, 0.3]),
    afar(3),
    { when: 0, wide: [1.6, 0.8, 0.32], tall: [1.9, 0.86, 0.3], page: [1.3, 0.92, 0.33] },
    { when: 4, wide: [1.25, 0.76, 0.235], tall: [1.12, 0.92, 0.3], page: [1.5, 0.88, 0.3] },
    { when: 32, wide: [0.62, 0.8, 0.235], tall: [0.5, 0.84, 0.27] },
  ],
  [
    title(4),
    after({ hit: "loosen", after: 0.5 }, [1.05, 0.32], [0.8, 0.29]),
    after({ word: 2 }, [0.8, 0.3], [0.58, 0.31]),
    afar(4),
    { when: 0, wide: CLOSE.wide, tall: [1.62, 0.84, 0.27] },
    { when: 6, wide: [0.95, 0.74, 0.235], tall: [0.72, 0.82, 0.3], page: [0.95, 0.82, 0.27] },
    { when: 26, wide: [1.5, 0.85, -0.01], tall: [1.18, 0.9, 0.25], page: [1.4, 0.9, 0.2] },
    { when: 35, wide: [0.5, 0.78, 0.235], tall: [0.44, 0.84, 0.27] },
  ],
  [
    title(5),
    after({ hit: "voice", after: 0.5 }, [1.1, 0.33], [0.84, 0.29]),
    after({ word: 2 }, [0.8, 0.3], [0.58, 0.31]),
    afar(5),
    { when: 0, wide: CLOSE.wide, tall: [1.3, 0.86, 0.27] },
    { when: 8, wide: [0.7, 0.72, 0.28], tall: [0.66, 0.8, 0.3] },
    { when: 30, wide: [0.44, 0.78, 0.3], tall: [0.38, 0.84, 0.3] },
  ],
  [
    title(6),
    after({ word: 3 }, [1.3, 0.66], [0.88, 0.62]),
    after({ word: 4 }, [0.86, 0.62], [0.62, 0.6]),
    { ...afar(6), wide: [0.36, MOST, 0.4], tall: [0.27, MOST, 0.4] },
    { when: 0, wide: [1.38, 0.7, 0.775], tall: [1.18, 0.86, 0.73], over: true },
    { when: 6, wide: [0.8, 0.74, 0.7], tall: [0.9, 0.84, 0.68], over: true },
    { when: 16, wide: [0.46, 0.76, 0.62], tall: [0.44, 0.84, 0.6], over: true },
  ],
  [
    title(7),
    after({ word: 1 }, [1.15, 0.32], [0.84, 0.29]),
    after({ word: 4 }, [0.8, 0.3], [0.58, 0.31]),
    afar(7),
    { when: 0, ...CLOSE },
    { when: 4, wide: [1, 0.72, 0.235], tall: [1, 0.8, 0.27] },
    { when: 20, wide: [2, 0.84, -0.12], tall: [2, 0.88, 0.12] },
    { when: 32, wide: [0.46, 0.78, 0.25], tall: [0.4, 0.84, 0.27] },
  ],
  [
    title(8),
    after({ word: 3 }, [1.3, 0.32], [0.9, 0.29]),
    after({ hit: "kick", after: 1.1 }, [0.86, 0.28], [0.8, 0.3]),
    { when: "half", wide: [2.6, 0.62, 0.4], tall: [2.3, 0.66, 0.4] },
    afar(8),
    { when: 0, wide: CLOSE.wide, tall: [1.18, 0.86, 0.27] },
    { when: 6, wide: [0.9, 0.74, 0.235], tall: [0.9, 0.82, 0.27] },
    { when: 22, wide: [0.42, 0.78, 0.25], tall: [0.36, 0.84, 0.27] },
  ],
  [
    title(9),
    after({ word: 2 }, [1.1, 0.32], [0.8, 0.29]),
    after({ word: 3 }, [0.8, 0.3], [0.58, 0.31]),
    { when: 0, wide: [1.3, 0.7, 0.12], tall: [1.25, 0.86, 0.27], page: [1.8, 0.8, 0.23] },
    { when: 4, wide: [2.5, 0.82, 0.34], tall: [1.96, 0.92, 0.43], page: [2.2, 0.86, 0.36] },
    { when: 20, wide: [0.85, 0.7, 0.235], tall: [0.85, 0.78, 0.27] },
    { when: 42, wide: [0.4, 0.78, 0.25], tall: [0.34, 0.84, 0.27] },
  ],
  [
    title(10),
    after({ word: 3 }, [1.6, 0.34], [1.05, 0.3]),
    after("half", [0.7, 0.28], [0.52, 0.31]),
    { when: 0, wide: CLOSE.wide, tall: [1.65, 0.84, 0.27] },
    { when: 4, wide: [1.12, 0.72, 0.235], tall: [1.1, 0.84, 0.27] },
    { when: 20, wide: [0.38, 0.78, 0.25], tall: [0.32, 0.84, 0.27] },
  ],
];

const HELD: Omit<Cut, "when"> = { wide: [1.12, 0.301, 0.569], tall: [0.665, 0.281, 0.41], drum: 10400 };
const SUNG: Cut[] = [
  ...CUTS[7]!.slice(0, 4),
  { when: 0, ...HELD },
  { when: 16, wide: [1.1, 0.72, 0.22], tall: [1.9, 0.65, 0.27] },
  { when: 24, wide: [2, 0.84, -0.12], tall: [2, 0.88, 0.12] },
  { when: 32, wide: [0.46, 0.78, 0.25], tall: [0.4, 0.84, 0.27] },
];

const PILE = { wide: { most: 1.22, x: 0.82, y: [0.235, 0.27] }, tall: { most: 1.1, x: 0.93, y: [0.27, 0.34] } } as const;
const HEARD: Cut[] = [
  { when: 0, left: LATER, wide: [0.25, MOST, 0.13], tall: [0.336, 0.3, 0.15], drum: 5200 },
  ...ANSWERS.map((when, index): Cut => ({ when, of: [index * 3, index * 3 + 3], wide: [1.85, 0.5, -0.16], tall: [1.32, 0.5, 0.24], drum: 5200 })),
  { when: 16, wide: CLOSE.wide, tall: [1.36, 0.86, 0.27] },
  { when: 28, wide: [0.85, 0.7, 0.235], tall: [0.85, 0.78, 0.27] },
  { when: 48, wide: [0.66, 0.88, 0.25], tall: [0.5, 0.88, 0.3] },
];

export const turnOf = (tip: number, w: number, drum: number, zoom: number) => Math.asin(clamp((tip - w / 2) / (drum * zoom), -0.6, 0.6));

type Framed = { frame: Frame; over: boolean; drum: number; of?: [number, number]; sway?: number };

export class Camera {
  private readonly piled: number[];
  private readonly pins = new Map<string, number>();

  constructor(
    private readonly score: Score,
    private readonly path: Path,
    private readonly closing: Closing,
    private readonly chorus?: Chorus,
  ) {
    this.piled = pileOf(score);
  }

  get cutTimes() {
    const { score, closing } = this;
    return [...score.rows.flatMap((_, line) => this.cutsOf(line).map((cut) => this.timeOf(line, cut.when))), closing.asked - 0.55];
  }

  shot(now: number, layout: Layout): Shot {
    const { path, closing, chorus } = this;
    if (now >= closing.asked - 0.55) return this.ending(now, layout);
    if (chorus && now >= chorus.from - 1e-4 && now < chorus.until - 1e-4) return this.held(chorus, chorus.nib(now), layout);
    return this.rolling(now, Math.min(path.lineOf(now), this.score.rows.length - 1), layout);
  }

  private cutsOf(line: number) {
    if (this.chorus?.line === line) return SUNG;
    return line < this.score.rows.length - 1 ? CUTS[line]! : HEARD;
  }

  private timeOf(line: number, when: When): number {
    const { score } = this;
    const row = score.rows[line]!;
    if (when === "title") return row.from;
    if (when === "knock") return row.knock;
    if (when === "half") return (row.from + row.knock) / 2;
    if (typeof when === "number") return row.drop + row.step * when;
    if ("word" in when) return score.notes.find((note) => note.track === row.track)!.words[when.word]![1];
    return score.hits(row, [when.hit], { from: row.from + when.after })[0]!.sec;
  }

  private pinned(sec: number, left: number, [zoom, , y]: Frame, drum: number, lean: number, { w, h, unit }: Layout) {
    const key = [sec, left, zoom, drum, w, h].join();
    const known = this.pins.get(key);
    if (known !== undefined) return known;
    const spot = this.path.spot(sec);
    let [low, high] = [0.02, 0.98];
    for (let turn = 0; turn < 20; turn++) {
      const x = (low + high) / 2;
      const view = { tip: [w * x, h * y] as [number, number], at: [spot.x, spot.y] as [number, number], zoom: zoom * unit, drum, turn: turnOf(w * x, w, drum, zoom * unit), lean, reach: drum * REACH };
      const ahead = (left - spot.x) / drum + view.turn > -HORIZON;
      const shown = ahead && [0, 0.45, 0.9].some((share) => project(view, left, spot.y + (share * h * (1 - y)) / (zoom * unit * NEAR))[0] > 0);
      if (shown) high = x;
      else low = x;
    }
    this.pins.set(key, low);
    return low;
  }

  private topped(sec: number, top: number, zoom: number, x: number, drum: number, line: number, { w, h, unit }: Layout) {
    const spot = this.path.spot(sec);
    const tip: [number, number] = [w * x, 0];
    const scale = zoom * unit;
    const view = { tip, at: [spot.x, spot.y] as [number, number], zoom: scale, drum, turn: turnOf(tip[0], w, drum, scale), lean: leanOf(line), reach: drum * REACH };
    return 1 - Math.max(...[LEFT, HEAD].map((across) => project(view, across, baseOf(top) + BROW)[1])) / h;
  }

  private pile(now: number, layout: Layout, lean: number): Framed {
    const { piled, path } = this;
    const { most, x, y } = layout.tall ? PILE.tall : PILE.wide;
    const drumAt = (u: number) => mix(DRUM, 4400, u);
    const zoomAt = (count: number) => {
      const u = count / piled.length;
      const sec = piled[count - 1]!;
      let [low, high]: [number, number] = [0.1, most];
      for (let turn = 0; turn < 18; turn++) {
        const zoom = Math.sqrt(low * high);
        if (this.pinned(sec, LATER, [zoom, 0, mix(y[0], y[1], u)], drumAt(u), lean, layout) < x) low = zoom;
        else high = zoom;
      }
      return low;
    };
    const shown = piled.filter((sec) => sec <= now + 0.02).length;
    const t = smooth(-0.02, 0.13, now - (piled[shown - 1] ?? 0));
    const before = Math.max(1, shown - 1) / piled.length;
    const u = mix(before, shown / piled.length, t);
    const key = [shown, layout.w, layout.h].join("p");
    const [from, to] = [Math.max(1, shown - 1), shown].map((count) => {
      const name = key + count;
      if (!this.pins.has(name)) this.pins.set(name, zoomAt(count));
      return this.pins.get(name)!;
    });
    const across = [Math.max(1, shown - 1), shown].map((count, index) => {
      const share = count / piled.length;
      return Math.min(x, this.pinned(piled[count - 1]!, LATER, [[from!, to!][index]!, 0, mix(y[0], y[1], share)], drumAt(share), lean, layout));
    });
    return { frame: [glide(from!, to!, t), mix(across[0]!, across[1]!, t), mix(y[0], y[1], u)], over: false, drum: drumAt(u) };
  }

  private frame(now: number, line: number, layout: Layout): Framed {
    const row = this.score.rows[line]!;
    const cuts = this.cutsOf(line);
    let found: Cut | undefined;
    let start = row.from;
    for (const cut of cuts) {
      const sec = this.timeOf(line, cut.when);
      if (now < sec - 1e-4) continue;
      found = cut;
      start = sec;
    }
    const lean = leanOf(line);
    if (cuts === HEARD && !found) {
      if (now < (this.piled[1] ?? 0)) return this.frameOf(title(line), row.from, line, layout);
      return this.pile(now, layout, lean);
    }
    const framed = this.frameOf(found ?? cuts[0]!, start, line, layout);
    return cuts === HEARD && found?.when === 0 ? { ...framed, sway: now - row.drop } : framed;
  }

  private frameOf(cut: Cut, start: number, line: number, layout: Layout): Framed {
    const [zoom, x, low] = layout.tall ? cut.tall : cut.wide;
    const drum = cut.drum ?? DRUM;
    const top = layout.tall ? cut.whole?.tall : cut.whole?.wide;
    const y = top === undefined ? low : this.topped(start, top, zoom, x, drum, line, layout);
    const across = cut.left === undefined ? x : Math.min(x, this.pinned(start, cut.left, [zoom, x, y], drum, leanOf(line), layout));
    return { frame: [zoom, across, y], over: cut.over ?? false, drum, ...(cut.of ? { of: cut.of } : {}) };
  }

  private held({ line, box }: Chorus, nib: Nib, { w, h, tall, unit }: Layout): Shot {
    const [near, x, y] = tall ? HELD.tall : HELD.wide;
    const { drum = DRUM } = HELD;
    const middle = (box.from[1] + box.to[1]) / 2;
    const [zoom, lean] = [near * unit, leanOf(line)];
    const from: View = { tip: [w * x, h * y], at: [DROP, middle], zoom, drum, turn: turnOf(w * x, w, drum, zoom), lean, reach: drum * REACH };
    const [left, low] = project(from, nib.x, nib.y);
    const turn = from.turn + (nib.x - DROP) / drum;
    const depth = Math.cos(turn) * drum * Math.cos(lean);
    const nearer = (from.reach - depth) / (from.reach - depth + (nib.y - middle) * Math.sin(lean));
    return { tip: [left, low], at: [nib.x, nib.y], zoom: zoom * nearer, drum, turn, lean, flat: false, over: false, pen: { lift: nib.up } };
  }

  private rolling(now: number, line: number, layout: Layout): Shot {
    const { score, path } = this;
    const { w, h, tall, unit } = layout;
    const row = score.rows[line]!;
    const spot = path.spot(now);
    const { frame: aimed, over, drum, of, sway } = this.frame(now, line, layout);
    let frame = aimed;
    let y = spot.y;
    if (line === 0 && now < row.from) frame = tall ? [1.75, 0.72, 0.4] : [2.5, 0.6, 0.4];
    if (line && now < row.from) {
      const enter = path.leave(line - 1);
      const t = smooth(enter, row.from, now);
      const last = this.frame(enter - 0.001, line - 1, layout);
      if (!last.over) frame = [glide(last.frame[0], frame[0], t), mix(last.frame[1], frame[1], t), mix(last.frame[2], frame[2], t)];
      y = mix(path.spot(enter - 0.001).y, path.spot(row.from).y, t);
    }
    const zoom = frame[0] * unit;
    const tip: [number, number] = [w * frame[1], h * frame[2]];
    const seen = { zoom, drum, lean: leanOf(line), flat: false, over };
    if (of) {
      const spots = this.piled.slice(...of).map((sec) => path.spot(sec).x);
      return { ...seen, tip, at: [(spots[0]! + spots.at(-1)!) / 2, spot.y], turn: 0, pen: { show: 0 } };
    }
    return { ...seen, tip, at: [spot.x, y], turn: turnOf(tip[0], w, drum, zoom), ...(sway === undefined ? {} : { sway }) };
  }

  private ending(now: number, { w, h, tall, unit }: Layout): Shot {
    const { closing } = this;
    const near = tall ? 0.172 * unit : (h * 0.75) / (baseOf(9) + 575 - BASE);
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

const leanOf = (line: number) => mix(0.02, 0.09, line / 11);
