import type { Moves } from "../../mv/stage/src/pose.ts";
import { mix, smooth } from "../../mv/stage/src/track.ts";
import { Trace } from "../../mv/stage/src/trace.ts";
import { SOLID, WIPED } from "../../trailer/src/records.ts";
import type { Score } from "../../trailer/src/score.ts";
import type { Crowd } from "../../trailer/src/marks.ts";
import { cooled, Scroll, type Bench, type Look, type Pull, type Table, type Whip } from "../../trailer/src/scroll.ts";
import { PITCH, SEAM } from "../../trailer/src/sheet.ts";
import { layoutOf, type Layout } from "../../trailer/src/shots.ts";
import { SongCamera } from "./camera.ts";
import { askedOf, crowdOf, fillsOf, groundOf, knocksOf, NOTE, titleOf, wordsOf, type Fill, type Span } from "./marks.ts";
import { actsOf } from "./scenes.ts";
import { SongPath, Tune } from "./sheet.ts";

const BELOW = 74;
const APART = 0.33;

const litOf = ({ cast }: Crowd, fills: Fill[], whips: Whip[]) => {
  const snares = new Set(whips.map(({ sec }) => Math.round(sec * 1e3)));
  const strikes = [...new Set(cast.strikes)].sort((a, b) => Number(snares.has(Math.round(b * 1e3))) - Number(snares.has(Math.round(a * 1e3))) || a - b);
  const lit = fills.flatMap(({ struck }) => struck.map(({ sec }) => sec));
  for (const strike of strikes) if (lit.every((one) => Math.abs(one - strike) >= APART)) lit.push(strike);
  return lit.sort((a, b) => a - b);
};

const inked = (scale: number, share: number) => Math.min(5.4, Math.max(2.4, NOTE * scale * share));

export class SongSheet {
  private constructor(
    readonly tune: Tune,
    readonly path: SongPath,
    readonly camera: SongCamera,
    readonly scroll: Scroll,
    readonly spans: Span[],
  ) {}

  static *build(bench: Bench, score: Score, moves: Moves, line: number): Generator<void, SongSheet> {
    const tune = new Tune(score, line);
    const path = new SongPath(tune);
    tune.said = askedOf(tune, path);
    const things = new Trace();
    const acts = actsOf({ tune, path, things });
    const { trace: spoken, spans } = wordsOf(tune, path, acts);
    yield;
    const { trace, heavy } = groundOf(tune, path, acts);
    yield;
    const making = crowdOf(tune, path, moves, spans, acts);
    let made = making.next();
    while (!made.done) {
      yield;
      made = making.next();
    }
    const title = titleOf(tune, path);
    const stroke = (from: Trace, pull: (look: Look, table: Table) => Pull | undefined) => {
      const table = bench.table(from);
      return { table, pull: (look: Look) => pull(look, table) };
    };
    const seen = ({ now, above }: Look, { trace }: Table) => trace.upTo(now - (Math.ceil(above / PITCH) + 1) * path.turn);
    const whips = [...tune.beats.filter((hit) => score.hits(tune.row, ["snare"], { from: hit.sec, to: hit.sec + 0.002 }).length > 0), ...tune.waits.flatMap(([knock, drop]) => (drop > knock + 0.05 ? [{ sec: knock, vel: 1.4 }, { sec: drop, vel: 1.5 }] : [{ sec: knock, vel: 1.4 }]))].sort((a, b) => a.sec - b.sec);
    const danced = tune.phrases.filter((phrase) => phrase.beat && phrase.from > tune.waits[0]![1] - 0.1);
    const scroll = new Scroll(bench, {
      wide: path.wide,
      round: path.round,
      seam: SEAM,
      top: PITCH + 90,
      foot: -PITCH * (path.lines + 0.6),
      shift: 630 - PITCH + BELOW,
      strokes: [
        stroke(trace, (look, table) => ({ width: mix(2.3, 4.2, look.far), bold: 6 * Math.max(1, look.scale) ** 0.7, fade: 1.6, press: 0.28, first: seen(look, table), live: true })),
        ...(line === SOLID ? [stroke(heavy, (look, table) => ({ width: 6.5, press: 0.1, first: seen(look, table), live: true, cool: cooled(look.scale) }))] : []),
        stroke(things, ({ far }) => ({ width: mix(3.2, 4.6, far), bold: 5.4, fade: 2, press: 0.24 })),
        stroke(title.trace, ({ far }) => ({ width: mix(5, 6, far), bold: 6.4, fade: 4 })),
        stroke(spoken, ({ scale }) => ({ width: inked(scale, 0.08), bold: inked(scale, 0.11), fade: 3 })),
        stroke(knocksOf(tune, path, spans), ({ far }) => ({ width: mix(6, 8, far), bold: 10, fade: 3, press: 0.28 })),
      ],
      crowd: made.value,
      whips,
      wave: (sec) => score.wave(sec),
      ...(line === 1 ? {} : { lit: litOf(made.value, fillsOf(tune), whips) }),
      ...(line === WIPED
        ? {
            layer: (now: number) => {
              const run = danced.filter((phrase) => phrase.drop && phrase.from <= now + 1e-3).at(-1);
              if (!run) return undefined;
              const next = tune.phrases.find((phrase) => phrase.from > run.from && !phrase.beat)?.from ?? score.seconds;
              const spread = Math.min(1, (now - run.from) / 0.3);
              const here = path.far(run.from);
              return { around: path.round, pitch: PITCH, from: mix(here, path.far(danced[0]!.from) - 200, danced[0] === run ? spread : 1), to: mix(here, path.far(next), spread) };
            },
          }
        : {}),
    });
    return new SongSheet(tune, path, new SongCamera(tune, path, title.wide, [...made.value.cast.births].sort((a, b) => a - b), spans, acts), scroll, spans);
  }

  draw(now: number, layout: Layout, lift = 0) {
    this.scroll.render(now, layout, { ...this.camera.shot(now, layout), pen: { lift: Math.max(lift, smooth(0.1, 0, now + 1.5)) } });
  }

  drawAt(now: number, w: number, h: number) {
    this.draw(now, layoutOf(w, h));
  }
}
