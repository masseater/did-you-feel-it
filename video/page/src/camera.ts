import { CUTS, DRUM, turnOf, type Layout, type Shot } from "../../trailer/src/shots.ts";
import type { Phrase, SongPath, Tune } from "./sheet.ts";

type Frame = readonly [zoom: number, x: number, y: number];
type Cut = { sec: number; wide: Frame; tall: Frame; over?: true };
type Pair = Omit<Cut, "sec">;

const NEAR = 1.25;
const LEAN = 0.05;
const CLOSE = 1.2;
const BODY = 150;
const SHARE = 0.72;

const QUIET: Pair[] = [
  { wide: [0.66, 0.76, 0.3], tall: [0.5, 0.8, 0.32] },
  { wide: [1.2, 0.66, 0.34], tall: [0.94, 0.72, 0.36] },
  { wide: [0.42, 0.78, 0.26], tall: [0.32, 0.84, 0.3] },
  { wide: [0.9, 0.7, 0.3], tall: [0.66, 0.78, 0.32] },
];
const SPEAK: Pair = { wide: [0.78, 0.56, 0.3], tall: [0.56, 0.54, 0.32] };
const HOLD: Pair = { wide: [0.36, 0.8, 0.25], tall: [0.27, 0.84, 0.3] };
const LAST: Pair = { wide: [0.22, 0.7, 0.2], tall: [0.17, 0.76, 0.24] };
const HELD: Array<{ when: number } & Pair> = [
  { when: 0, wide: [1.34, 0.7, 0.2], tall: [1.36, 0.86, 0.27] },
  { when: 28, wide: [0.85, 0.7, 0.235], tall: [0.85, 0.78, 0.27] },
  { when: 48, wide: [0.5, 0.78, 0.25], tall: [0.4, 0.86, 0.3] },
];

const framesOf = (line: number) => (CUTS[line] ? CUTS[line]!.flatMap(({ when, wide, tall, over }) => (typeof when === "number" ? [{ when, wide, tall, ...(over ? { over } : {}) }] : [])) : HELD);

export class SongCamera {
  readonly cuts: Cut[] = [];

  constructor(
    private readonly tune: Tune,
    private readonly path: SongPath,
    wide: number,
    private readonly births: number[],
  ) {
    const { phrases, waits, said, row, line, bar, score } = tune;
    const all: Cut[] = [];
    const frames = framesOf(line);
    const steady = frames.filter(({ wide }) => wide[0] < 1.45 && wide[0] > 0.3);
    const close = frames.filter(({ wide }) => wide[0] >= 1.45);
    const upside = frames.find((frame) => frame.over) ? { over: true as const } : {};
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
        const detail = close[beat % Math.max(1, close.length)];
        if (beat % 2 === 1 && bars >= 4) all.push({ sec: from + (to - from) / 2, ...(detail ? { wide: detail.wide, tall: detail.tall } : { wide: [2.1, 0.82, 0.3], tall: [1.9, 0.86, 0.32] }), ...upside });
        beat++;
        return;
      }
      beat = 0;
      if (index === 0) return;
      all.push({ sec: from, ...QUIET[quiet++ % QUIET.length]! });
    });
    for (const { words, silent } of said) {
      if (silent) continue;
      const first = words[0]![1];
      const sec = Math.floor((first - 0.12) / bar) * bar;
      const until = words.at(-1)![1] + 0.9;
      for (let at = all.length - 1; at >= 0; at--) if (all[at]!.sec >= sec - 0.01 && all[at]!.sec < until) all.splice(at, 1);
      if (!waits.some(([knock, drop]) => sec >= knock && sec < drop)) all.push({ sec, ...SPEAK });
    }
    for (const [knock, drop] of waits) if (drop > knock + 0.05) all.push({ sec: knock, ...HOLD });
    const fit = (across: number, room: number) => Math.min(0.9, Math.max(0.24, (across * room) / (NEAR * (wide + 420))));
    all.push({ sec: -10, wide: [fit(0.76, 1920), 0.76, 0.34], tall: [fit(0.84, 1080), 0.84, 0.36] });
    all.push({ sec: score.seconds - bar * 3, ...LAST });
    all.sort((a, b) => a.sec - b.sec);
    this.cuts = all.flatMap((cut, index) => this.peopled(cut, all[index + 1]?.sec ?? score.seconds)).sort((a, b) => a.sec - b.sec);
  }

  private peopled(cut: Cut, until: number): Cut[] {
    const { tune, path, births } = this;
    const { wide, tall } = cut;
    if (Math.max(wide[0], tall[0]) < CLOSE || !tune.phraseAt(cut.sec).beat) return [cut];
    const reach = Math.min((wide[1] * 1920) / wide[0], (tall[1] * 1080) / tall[0]) - BODY;
    const filled = (from: number) => {
      const spots = Array.from({ length: 24 }, (_, index) => from + ((until - from) * (index + 0.5)) / 24);
      const some = (sec: number) => {
        const last = births[births.findLastIndex((birth) => birth <= sec)];
        return last !== undefined && path.far(sec) - path.far(last) < reach;
      };
      return spots.filter(some).length / spots.length;
    };
    if (births.some((birth) => Math.abs(birth - cut.sec) < 0.2) && filled(cut.sec) >= SHARE) return [cut];
    const sec = births.find((birth) => birth > cut.sec - 0.05);
    return sec !== undefined && sec < until - tune.bar && filled(sec) >= SHARE ? [{ ...cut, sec: Math.max(cut.sec, sec - 0.01) }] : [];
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
