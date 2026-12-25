import { project } from "../../mv/stage/src/view.ts";
import { CUTS, DRUM, REACH, turnOf, type Layout, type Shot } from "../../trailer/src/shots.ts";
import { fillsOf, type Fill, type Span } from "./marks.ts";
import { returnOf } from "./return.ts";
import { actOf, type Act, type Frame, type Pair } from "./scenes.ts";
import type { Phrase, SongPath, Tune } from "./sheet.ts";

type Cut = { sec: number; said?: true; set?: true; asks?: true } & Pair;

const NEAR = 1.25;
const LEAN = 0.05;
const BODY = 280;
const SHARE = 0.86;
const ALL = 0.98;
const WAIT = 0.5;
const LONE = 2;
const SAMPLES = 60;
const FAR = 0.85;
const HUSH = 0.56;
const RESTED = 1.1;
const LOOSE = 1.12;

const QUIET: Pair[] = [
  { wide: [0.66, 0.76, 0.3], tall: [0.5, 0.8, 0.32] },
  { wide: [1.2, 0.66, 0.34], tall: [0.94, 0.72, 0.36] },
  { wide: [0.42, 0.78, 0.26], tall: [0.32, 0.84, 0.3] },
  { wide: [0.9, 0.7, 0.3], tall: [0.66, 0.78, 0.32] },
];
const SPEAK: Pair = { wide: [0.78, 0.56, 0.3], tall: [0.56, 0.46, 0.32] };
const BELOW: Frame = [0.78, 0.56, 0.5];
const HUSHED: Frame = [0.92, 0.74, 0.56];
const MARGIN = 60;
const EDGES = [1, 1.1, 1.2, 1.3];
const LEAST = 0.18;
const READ = 1.5;
const LATE = 0.9;
const READABLE = 0.92;
const AGAIN = 1.2;
const ALIKE = 1.4;
const SMALLEST = { wide: 0.36, tall: 0.22 };
const SIZE = { wide: [1920, 1080], tall: [1080, 1920] } as const;
const SHAPES = ["wide", "tall"] as const;
const SUNG: Pair = { wide: [1.2, 0.76, 0.36], tall: [0.74, 0.86, 0.38] };
const ASKING: Pair = { wide: [0.92, 0.74, 0.32], tall: [0.62, 0.84, 0.36] };
const HOLD: Pair = { wide: [0.36, 0.8, 0.25], tall: [0.27, 0.84, 0.3] };
const LAST: Pair = { wide: [0.22, 0.7, 0.2], tall: [0.17, 0.76, 0.24] };
const HELD: Array<{ when: number } & Pair> = [
  { when: 0, wide: [1.34, 0.7, 0.2], tall: [1.36, 0.86, 0.27] },
  { when: 28, wide: [0.85, 0.7, 0.235], tall: [0.85, 0.78, 0.27] },
  { when: 48, wide: [0.5, 0.78, 0.25], tall: [0.4, 0.86, 0.3] },
];

const ASKED: Record<number, Pair> = {
  1: { wide: [1.34, 0.72, 0.24], tall: [1.2, 0.84, 0.3] },
  2: { wide: [0.5, 0.78, 0.25], tall: [0.4, 0.86, 0.3] },
  3: { wide: [0.85, 0.72, 0.26], tall: [0.85, 0.8, 0.3] },
  4: { wide: [1.6, 0.74, 0.24], tall: [1.4, 0.86, 0.3] },
  5: { wide: [0.6, 0.76, 0.27], tall: [0.5, 0.84, 0.31] },
  6: { wide: [1.34, 0.72, 0.24], tall: [1.2, 0.84, 0.3] },
  7: { wide: [0.9, 0.7, 0.28], tall: [0.8, 0.8, 0.32] },
  9: { wide: [0.62, 0.76, 0.28], tall: [0.5, 0.84, 0.32] },
};
const SHAKEN: Array<{ bar: number } & Pair> = [
  { bar: 0, wide: [0.42, 0.74, 0.2], tall: [0.36, 0.8, 0.28] },
  { bar: 4, wide: [0.5, 0.68, 0.18], tall: [0.46, 0.72, 0.28] },
  { bar: 7, wide: [0.6, 0.7, 0.18], tall: [0.6, 0.76, 0.3] },
  { bar: 11, wide: [0.66, 0.64, 0.16], tall: [0.7, 0.72, 0.3] },
  { bar: 16, wide: [0.5, 0.86, 0.26], tall: [0.36, 0.92, 0.34] },
  { bar: 20, wide: [0.3, 0.76, 0.24], tall: [0.24, 0.8, 0.28] },
  { bar: 26, wide: [0.46, 0.7, 0.2], tall: [0.4, 0.74, 0.28] },
  { bar: 32, wide: [0.28, 0.74, 0.22], tall: [0.22, 0.78, 0.26] },
];

const FEET: Pair = { wide: [2.4, 0.84, 0.3], tall: [1.9, 0.86, 0.32] };
const FACES: Pair = { wide: [2.1, 0.84, -0.16], tall: [1.7, 0.88, 0.3] };
const HUNG: Array<Pair & { over: true }> = [
  { wide: [2.4, 0.84, 0.72], tall: [1.7, 0.86, 0.6], over: true },
  { wide: [2.1, 0.84, 1.16], tall: [1.4, 0.88, 0.58], over: true },
];
const RISEN = 0.16;
const TALLEST = 620;
const WHOLE = 1.45;
const PART = 2.4;

const faced = (y: number, over?: true) => (over ? y > 1 : y < 0);

const upright = ([zoom, x, y]: Frame, high: number, over?: true): Frame => {
  const face = faced(y, over);
  const near = face || zoom >= PART ? zoom : Math.min(zoom, (high * WHOLE) / 1080);
  const foot = (face ? 0.95 : 0.985) - (near * TALLEST) / high;
  if (face) return [near, x, over ? 1 - foot : foot];
  if (foot < 0.05) return [zoom, x, y];
  return [near, x, over ? Math.max(y, 1 - foot) : Math.min(y, foot)];
};

const framesOf = (line: number) =>
  CUTS[line] ? CUTS[line]!.flatMap(({ when, wide, tall, page = tall, over }) => (typeof when === "number" ? [over ? { when, wide, tall: [page[0], page[1], page[2] - RISEN] as const, over } : { when, wide, tall: page }] : [])) : HELD;

export class SongCamera {
  readonly cuts: Cut[] = [];

  constructor(
    private readonly tune: Tune,
    private readonly path: SongPath,
    wide: number,
    private readonly births: number[],
    private readonly spans: Span[],
    acts: Act[],
  ) {
    const { phrases, waits, said, row, line, bar, score } = tune;
    const all: Cut[] = [];
    const frames = framesOf(line);
    const steady = frames.flatMap(({ when: _, ...frame }): Pair[] => (frame.wide[0] < 1.45 && frame.wide[0] > 0.3 ? [frame] : []));
    const own = frames.filter(({ wide }) => wide[0] >= 1.45);
    const close: Pair[] = frames.some((frame) => "over" in frame) ? HUNG : own.length ? [...own.map(({ wide, tall }) => ({ wide, tall })), own.some(({ wide }) => wide[2] < 0) ? FEET : FACES] : [FEET, FACES];
    let quiet = 0;
    let beat = 0;
    phrases.forEach((phrase: Phrase, index) => {
      const { from, to, bars } = phrase;
      if (phrase.drop) {
        for (const { when, ...frame } of frames) if (from + when * row.step < to - row.step * 4) all.push({ sec: from + when * row.step, ...frame });
        beat = 1;
        return;
      }
      if (phrase.beat) {
        all.push({ sec: from, ...steady[(beat * 2 + 1) % steady.length]! });
        if (beat % 2 === 1 && bars >= 4) all.push({ sec: from + (to - from) / 2, ...close[((beat - 1) / 2) % close.length]! });
        beat++;
        return;
      }
      beat = 0;
      if (index === 0) return;
      const own = actOf(acts, phrase)?.frames?.filter((frame) => frame.bar >= phrase.bar && frame.bar < phrase.bar + bars) ?? [];
      for (const { bar: at, ...frame } of own) all.push({ sec: at * bar, ...frame, set: true });
      if (!own.length) all.push({ sec: from, ...QUIET[quiet++ % QUIET.length]! });
    });
    const back = line === 11 ? returnOf(score, row) : undefined;
    if (back) {
      const start = back.asked[0]!.at(-1)!.sec;
      for (let at = all.length - 1; at >= 0; at--) if (all[at]!.sec > start) all.splice(at, 1);
      for (const [index, frame] of Object.entries(ASKED)) all.push({ sec: back.asked[Number(index)]![0]!.sec, ...frame });
      for (const { bar: after, ...frame } of SHAKEN) all.push({ sec: back.shocks[0]!.sec + after * bar, ...frame });
      all.sort((a, b) => a.sec - b.sec);
    }
    const drops = [...waits.map(([, drop]) => drop), ...phrases.filter((phrase) => phrase.drop).map((phrase) => phrase.from)].sort((a, b) => a - b);
    for (const [index, { words, silent, until: end, ends }] of said.entries()) {
      const first = words[0]![1];
      if (end) {
        for (const cut of all) if (cut.sec >= first - 0.01 && cut.sec < end) cut.sec = end;
        all.push({ sec: first, ...SUNG });
      }
      if (silent) continue;
      const beat = ends ? bar / 2 : bar;
      const sec = Math.max(Math.floor((first - 0.12) / beat) * beat, ends && index ? spans[index - 1]!.words.at(-1)!.done + READABLE : 0);
      const until = Math.min(spans[index]!.words.at(-1)!.done + READ, drops.find((drop) => drop > words.at(-1)![1]) ?? Infinity) - 0.03;
      const put = all.filter((cut) => cut.sec >= sec - 0.01 && cut.sec < until);
      for (const cut of put) all.splice(all.indexOf(cut), 1);
      const back = Math.ceil(until / bar) * bar;
      if (put.length && (all.find((cut) => cut.sec > sec)?.sec ?? score.seconds) - back > bar * RESTED) all.push({ ...put.at(-1)!, sec: back });
      if (!waits.some(([knock, drop]) => sec >= knock && sec < drop)) all.push({ sec, ...(ends ? { ...ASKING, ...(line === 6 ? { wide: HUSHED } : {}), asks: true as const } : line === 6 ? { ...SPEAK, wide: BELOW } : SPEAK), said: true });
    }
    for (const [knock, drop] of waits) if (drop > knock + 0.05) all.push({ sec: knock, ...(said.some(({ words, silent }) => silent && words[0]![1] >= knock - 0.05 && words[0]![1] < drop) ? ASKING : HOLD) });
    const fit = (across: number, room: number) => Math.max(0.24, (across * room) / (NEAR * (wide + 420 + path.far(READ) - path.far(0))));
    all.push({ sec: -10, wide: [fit(0.76, 1920), 0.76, 0.34], tall: [fit(0.84, 1080), 0.84, 0.36] });
    all.push({ sec: Math.max(score.seconds - bar * 3, (tune.doors.at(-1) ?? 0) + bar * RESTED, (said.at(-1)?.ends ?? 0) + AGAIN), ...LAST });
    all.sort((a, b) => a.sec - b.sec);
    for (const fill of fillsOf(tune)) this.open(fill, all, steady);
    for (let index = all.length - 1; index >= 0; index--) this.cuts[index] = all[index]!.said ? all[index]! : this.peopled(all[index]!, all[index + 1]?.sec ?? score.seconds, this.cuts[index + 1]?.sec ?? score.seconds);
    for (const [index, span] of spans.entries()) if (!said[index]!.until) this.read(span, drops);
  }

  private open({ from, to, struck }: Fill, all: Cut[], steady: Pair[]) {
    const { path, tune } = this;
    const at = all.findLastIndex((cut) => cut.sec <= from + 0.01);
    const [cut, next] = [all[at]!, all[at + 1]];
    const reach = (path.far(struck.at(-1)!.sec) - path.far(from) + BODY) * NEAR;
    const fit = (zoom: number, x: number, shape: (typeof SHAPES)[number]) => Math.min(zoom, (SIZE[shape][0] * x) / reach);
    if (cut.said || cut.wide[0] < LOOSE * fit(Infinity, cut.wide[1], "wide") || to - from > tune.bar * 2.1 || (next && next.sec < to - 0.1)) return;
    const frames = steady.map(({ wide: [zoom, x, y], tall: [high, over, down], ...rest }) => ({ ...rest, wide: [fit(zoom, x, "wide"), x, y] as const, tall: [fit(high, over, "tall"), over, down] as const }));
    const unlike = ({ wide }: Pair) => Math.abs(Math.log(wide[0] / (next?.wide[0] ?? 1)));
    const fresh = from - cut.sec < tune.bar / 2;
    all.splice(fresh ? at : at + 1, Number(fresh), { sec: fresh ? cut.sec : from - 0.01, ...frames.reduce((best, frame) => (unlike(frame) > unlike(best) ? frame : best)) });
  }

  private read(span: Span, drops: number[]) {
    const { cuts } = this;
    const [first, done] = [span.words[0]!.sec, span.words.at(-1)!.done];
    const drop = drops.find((one) => one > span.words.at(-1)!.sec) ?? Infinity;
    const until = Math.min(done + READ, drop, cuts.find((cut) => cut.asks && cut.sec > done)?.sec ?? Infinity);
    const from = cuts.findLastIndex((cut) => cut.sec <= first + 0.01);
    const to = cuts.findLastIndex((cut) => cut.sec < until - 0.03);
    const end = (at: number) => Math.min(until, cuts[at + 1]?.sec ?? Infinity);
    for (const shape of SHAPES) {
      for (let at = from; at <= to; at++) cuts[at] = { ...cuts[at]!, [shape]: this.whole(cuts[at]![shape], shape, span, Math.max(first, cuts[at]!.sec), end(at)) };
      for (let at = from; at < to; at++) {
        const [one, two] = [cuts[at]!, cuts[at + 1]!];
        if (Math.max(one[shape][0] / two[shape][0], two[shape][0] / one[shape][0]) > ALIKE) continue;
        const frame = this.whole(one[shape][0] < two[shape][0] ? one[shape] : two[shape], shape, span, Math.max(first, one.sec), end(at + 1));
        cuts[at] = { ...one, [shape]: frame };
        cuts[at + 1] = { ...two, [shape]: frame };
      }
      if (drop - done > LATE) continue;
      const after = cuts.findIndex((cut) => cut.sec > drop + 0.1);
      const frame = this.whole(cuts[after]![shape], shape, span, cuts[after]!.sec, cuts[after]!.sec + AGAIN);
      if (frame[0] >= SMALLEST[shape]) cuts[after] = { ...cuts[after]!, [shape]: frame };
    }
  }

  private whole(frame: Frame, shape: (typeof SHAPES)[number], span: Span, from: number, to: number): Frame {
    for (const edge of EDGES) {
      const kept = this.within(edge, frame, shape, span, from, to);
      if (kept[0] >= LEAST) return kept;
    }
    return frame;
  }

  private within(edge: number, [zoom, x, y]: Frame, shape: (typeof SHAPES)[number], span: Span, from: number, to: number): Frame {
    const { path } = this;
    const [w, h] = SIZE[shape];
    const seen = (scale: number, tip: number, far: number, now: number) => {
      const { x: at, y: base, line } = path.spot(now);
      const view = { tip: [w * tip, h * y] as [number, number], at: [at, base] as [number, number], zoom: scale, drum: DRUM, turn: turnOf(w * tip, w, DRUM, scale), lean: LEAN, reach: DRUM * REACH };
      const place = far + (span.line - line) * path.round;
      return Math.abs((place - at) / DRUM + view.turn) > edge ? (place < at ? -Infinity : Infinity) : project(view, place, span.y)[0];
    };
    const left = span.from + 90;
    const fit = (scale: number): number | undefined => {
      let [low, high] = [0.3, 0.94];
      if (seen(scale, high, left, to) < MARGIN) return undefined;
      for (let turn = 0; turn < 9; turn++) {
        const tip = (low + high) / 2;
        if (seen(scale, tip, left, to) < MARGIN) low = tip;
        else high = tip;
      }
      const tip = Math.max(x, high);
      const inside = (tip: number) => span.words.every(({ sec, done, end }) => sec > to || seen(scale, tip, end, Math.min(to, Math.max(from, done))) < w - MARGIN);
      return inside(tip) ? tip : inside(high) ? high : undefined;
    };
    const kept = fit(zoom);
    if (kept !== undefined) return [zoom, kept, y];
    let [low, high] = [0.1, zoom];
    for (let turn = 0; turn < 10; turn++) {
      const scale = (low + high) / 2;
      if (fit(scale) === undefined) high = scale;
      else low = scale;
    }
    return [low, fit(low) ?? x, y];
  }

  private peopled(cut: Cut, planned: number, until: number): Cut {
    const { tune, path, births } = this;
    const beat = tune.phraseAt(cut.sec).beat;
    if (cut.set || (!beat && !births.some((birth) => birth > cut.sec - LONE && birth < until))) return cut;
    const before = births.findLast((birth) => birth < cut.sec + 0.2) ?? -Infinity;
    const first = before > cut.sec - 0.2 ? undefined : births.find((birth) => birth > cut.sec);
    const waits = beat && first !== undefined && first < planned - tune.bar && (first < cut.sec + WAIT || before < cut.sec - LONE);
    const sec = waits ? first - 0.01 : cut.sec;
    const behind = Array.from({ length: SAMPLES }, (_, index) => {
      const now = sec + ((until - sec) * (index + 0.5)) / SAMPLES;
      const last = births[births.findLastIndex((birth) => birth <= now)];
      return last === undefined ? Infinity : path.far(now) - path.far(last);
    }).sort((a, b) => a - b);
    const fit = ([zoom, x, y]: Frame, width: number): Frame => {
      const face = faced(y, cut.over);
      const room = (behind[Math.floor(SAMPLES * (face ? ALL : SHARE))]! + BODY) * (face ? NEAR : 1);
      return [Math.min(zoom, Math.max(Math.min(zoom, beat ? FAR : HUSH), (width * x) / room)), x, y];
    };
    const hung = cut.over ?? (tune.line === 6 || undefined);
    return { ...cut, sec, wide: upright(fit(cut.wide, 1920), 1080, hung), tall: upright(fit(cut.tall, 1080), 1920, hung) };
  }

  shot(now: number, { w, h, tall, unit }: Layout): Shot {
    const cut = this.cuts[Math.max(0, this.cuts.findLastIndex((one) => one.sec <= now + 1e-4))]!;
    const [scale, x, y] = tall ? cut.tall : cut.wide;
    const zoom = scale * unit;
    const tip: [number, number] = [w * x, h * y];
    const spot = this.path.spot(Math.min(now, this.tune.score.seconds));
    return { tip, at: [spot.x, spot.y], zoom, drum: DRUM, turn: turnOf(tip[0], w, DRUM, zoom), lean: LEAN, flat: false, over: cut.over ?? false };
  }
}
