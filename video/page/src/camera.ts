import { CUTS, DRUM, turnOf, type Layout, type Shot } from "../../trailer/src/shots.ts";
import { returnOf } from "./return.ts";
import type { Phrase, SongPath, Tune } from "./sheet.ts";

type Frame = readonly [zoom: number, x: number, y: number];
type Cut = { sec: number; wide: Frame; tall: Frame; over?: true };
type Pair = Omit<Cut, "sec">;

const NEAR = 1.25;
const LEAN = 0.05;
const BODY = 280;
const SHARE = 0.86;
const SAMPLES = 60;
const FAR = 0.85;

const QUIET: Pair[] = [
  { wide: [0.66, 0.76, 0.3], tall: [0.5, 0.8, 0.32] },
  { wide: [1.2, 0.66, 0.34], tall: [0.94, 0.72, 0.36] },
  { wide: [0.42, 0.78, 0.26], tall: [0.32, 0.84, 0.3] },
  { wide: [0.9, 0.7, 0.3], tall: [0.66, 0.78, 0.32] },
];
const SPEAK: Pair = { wide: [0.78, 0.56, 0.3], tall: [0.56, 0.46, 0.32] };
const BELOW: Frame = [0.78, 0.56, 0.5];
const MARGIN = 70;
const SUNG: Pair = { wide: [1.2, 0.76, 0.36], tall: [0.74, 0.86, 0.38] };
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

const FEET: Pair = { wide: [2.8, 0.84, 0.3], tall: [1.9, 0.86, 0.32] };
const FACES: Pair = { wide: [2.1, 0.84, -0.16], tall: [1.7, 0.88, 0.3] };
const HUNG: Array<Pair & { over: true }> = [
  { wide: [2.8, 0.84, 0.72], tall: [1.7, 0.86, 0.6], over: true },
  { wide: [2.1, 0.84, 1.16], tall: [1.4, 0.88, 0.58], over: true },
];
const RISEN = 0.16;
const TALLEST = 620;
const WHOLE = 1.45;
const PART = 2.4;

const upright = ([zoom, x, y]: Frame, high: number, over?: true): Frame => {
  const face = over ? y > 1 : y < 0;
  const near = face || zoom >= PART ? zoom : Math.min(zoom, (high * WHOLE) / 1080);
  const foot = (face ? 0.95 : 0.985) - (near * TALLEST) / high;
  if (face) return [near, x, over ? 1 - foot : foot];
  if (foot < 0.05) return [zoom, x, y];
  return [near, x, over ? Math.max(y, 1 - foot) : Math.min(y, foot)];
};

const framesOf = (line: number) =>
  CUTS[line] ? CUTS[line]!.flatMap(({ when, wide, tall, over }) => (typeof when === "number" ? [over ? { when, wide, tall: [tall[0], tall[1], tall[2] - RISEN] as const, over } : { when, wide, tall }] : [])) : HELD;

export class SongCamera {
  readonly cuts: Cut[] = [];

  constructor(
    private readonly tune: Tune,
    private readonly path: SongPath,
    wide: number,
    private readonly births: number[],
    ahead: number[],
  ) {
    const { phrases, waits, said, row, line, bar, score } = tune;
    const all: Cut[] = [];
    const frames = framesOf(line);
    const steady = frames.filter(({ wide }) => wide[0] < 1.45 && wide[0] > 0.3);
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
        const { when: _, ...frame } = steady[(beat * 2 + 1) % steady.length]!;
        all.push({ sec: from, ...frame });
        if (beat % 2 === 1 && bars >= 4) all.push({ sec: from + (to - from) / 2, ...close[((beat - 1) / 2) % close.length]! });
        beat++;
        return;
      }
      beat = 0;
      if (index === 0) return;
      all.push({ sec: from, ...QUIET[quiet++ % QUIET.length]! });
    });
    const back = line === 11 ? returnOf(score, row) : undefined;
    if (back) {
      const start = back.asked[0]!.at(-1)!.sec;
      for (let at = all.length - 1; at >= 0; at--) if (all[at]!.sec > start) all.splice(at, 1);
      for (const [index, frame] of Object.entries(ASKED)) all.push({ sec: back.asked[Number(index)]![0]!.sec, ...frame });
      for (const { bar: after, ...frame } of SHAKEN) all.push({ sec: back.shocks[0]!.sec + after * bar, ...frame });
      all.sort((a, b) => a.sec - b.sec);
    }
    const written = ([zoom, x, y]: Frame, width: number, far: number): Frame => [Math.min(zoom, (width * (1 - x) - MARGIN) / far), x, y];
    for (const [index, { words, silent, until: end }] of said.entries()) {
      const first = words[0]![1];
      if (end) {
        for (const cut of all) if (cut.sec >= first - 0.01 && cut.sec < end) cut.sec = end;
        all.push({ sec: first, ...SUNG });
      }
      if (silent) continue;
      const sec = Math.floor((first - 0.12) / bar) * bar;
      const until = words.at(-1)![1] + 0.9;
      for (let at = all.length - 1; at >= 0; at--) if (all[at]!.sec >= sec - 0.01 && all[at]!.sec < until) all.splice(at, 1);
      if (!waits.some(([knock, drop]) => sec >= knock && sec < drop)) all.push({ sec, wide: written(line === 6 ? BELOW : SPEAK.wide, 1920, ahead[index]!), tall: written(SPEAK.tall, 1080, ahead[index]!) });
    }
    for (const [knock, drop] of waits) if (drop > knock + 0.05) all.push({ sec: knock, ...HOLD });
    const fit = (across: number, room: number) => Math.min(0.9, Math.max(0.24, (across * room) / (NEAR * (wide + 420))));
    all.push({ sec: -10, wide: [fit(0.76, 1920), 0.76, 0.34], tall: [fit(0.84, 1080), 0.84, 0.36] });
    all.push({ sec: score.seconds - bar * 3, ...LAST });
    all.sort((a, b) => a.sec - b.sec);
    this.cuts = all.map((cut, index) => this.peopled(cut, all[index + 1]?.sec ?? score.seconds));
  }

  private peopled(cut: Cut, until: number): Cut {
    const { tune, path, births } = this;
    if (!tune.phraseAt(cut.sec).beat) return cut;
    const near = births.some((birth) => Math.abs(birth - cut.sec) < 0.2);
    const first = near ? undefined : births.find((birth) => birth > cut.sec);
    const sec = first !== undefined && first < until - tune.bar ? first - 0.01 : cut.sec;
    const behind = Array.from({ length: SAMPLES }, (_, index) => {
      const now = sec + ((until - sec) * (index + 0.5)) / SAMPLES;
      const last = births[births.findLastIndex((birth) => birth <= now)];
      return last === undefined ? Infinity : path.far(now) - path.far(last);
    }).sort((a, b) => a - b);
    const room = behind[Math.floor(SAMPLES * SHARE)]! + BODY;
    const fit = ([zoom, x, y]: Frame, width: number): Frame => [Math.min(zoom, Math.max(Math.min(zoom, FAR), (width * x) / room)), x, y];
    return { ...cut, sec, wide: upright(fit(cut.wide, 1920), 1080, cut.over), tall: upright(fit(cut.tall, 1080), 1920, cut.over) };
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
