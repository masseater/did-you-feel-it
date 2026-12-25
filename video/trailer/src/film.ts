import { readMoves } from "../../mv/stage/src/pose.ts";
import type { Paper } from "../../mv/stage/src/paper.ts";
import type { Stage } from "../../mv/stage/src/stage.ts";
import type { Trace } from "../../mv/stage/src/trace.ts";
import { mix, smooth } from "../../mv/stage/src/track.ts";
import type { View } from "../../mv/stage/src/view.ts";
import { Closing } from "./closing.ts";
import { chorusOf, crowdOf, groundLine, knocks, notes, signature, titles } from "./marks.ts";
import { riseOf, WIPED } from "./records.ts";
import { Score } from "./score.ts";
import { Bench, cooled, Scroll, type Look, type Pull } from "./scroll.ts";
import { baseOf, DROP, FOOT, Path, PITCH, ROUND, SEAM, TOP, TOUCH, WIDE } from "./sheet.ts";
import { Camera, layoutOf, type Layout, type Shot } from "./shots.ts";

const GLAZE = 0.55;
const LAP = 1e6;
const WIPE = { below: 74, long: 0.12 };

export class Film {
  readonly score: Score;
  readonly path: Path;
  readonly closing: Closing;
  readonly camera: Camera;
  readonly bench: Bench;
  readonly scroll: Scroll;

  constructor(canvas: HTMLCanvasElement, data: ArrayBuffer, clips: ArrayBuffer) {
    const score = (this.score = new Score(data));
    const path = (this.path = new Path(score, riseOf(score)));
    const closing = (this.closing = new Closing(score));
    const chorus = chorusOf(score);
    this.camera = new Camera(score, path, closing, chorus);
    const bench = (this.bench = new Bench(canvas));
    const { trace, heavy } = groundLine(score, path);
    const stroke = (made: Trace, pull: (look: Look) => Pull | undefined) => ({ table: bench.table(made), pull });
    this.scroll = new Scroll(bench, {
      wide: WIDE,
      round: ROUND,
      seam: SEAM,
      top: TOP,
      foot: FOOT,
      shift: 630 - 2 * PITCH - (baseOf(WIPED) - WIPE.below),
      strokes: [
        stroke(trace, ({ scale, far }) => ({ width: mix(2.3, 4.2, far), bold: 6 * Math.max(1, scale) ** 0.7, fade: 1.6, press: 0.28, live: true })),
        stroke(heavy, ({ scale }) => ({ width: 6.5, press: 0.1, live: true, cool: cooled(scale) })),
        stroke(titles(score, chorus), ({ far }) => ({ width: mix(4.4, 5.2, far), bold: 6.4, fade: 4 })),
        stroke(notes(score, path), ({ far }) => ({ width: mix(3.1, 5, far), bold: 5, fade: 3 })),
        stroke(knocks(score), ({ far }) => ({ width: mix(6, 8, far), bold: 10, fade: 3, press: 0.28 })),
        stroke(closing.ink, ({ now, thick }) => (now > closing.from - 0.01 ? { width: 20 / thick } : undefined)),
        stroke(signature(closing), ({ now }) => (now > closing.sea ? { width: 4.4 } : undefined)),
      ],
      crowd: crowdOf(score, path, readMoves(clips)),
      whips: score.rows.flatMap((row) => [{ sec: row.knock, vel: 1.4 }, { sec: row.drop, vel: 1.5 }, ...score.hits(row, ["snare"], { from: row.drop, to: row.end + 0.01 })]).sort((a, b) => a.sec - b.sec),
      wave: (sec) => score.wave(sec),
      layer: (now) => this.wiped(now),
      glaze: (now, shot) => (shot.flat && now > closing.sea ? { x: mix(WIDE + 3600, -5200, smooth(closing.sea + 1.5, closing.dark - 0.9, now)), show: GLAZE, far: 1 } : undefined),
    });
  }

  get stage(): Stage {
    return this.bench.stage;
  }

  private wiped(now: number): Paper["layer"] {
    const since = now - this.score.rows[WIPED]!.drop;
    if (since < 0) return undefined;
    const spread = Math.min(1, since / WIPE.long);
    return { around: LAP, pitch: PITCH, from: LAP + mix(DROP, -900, spread), to: LAP + mix(DROP, WIDE + 1600, spread) };
  }

  draw(now: number, w: number, h: number, lift = 0) {
    const { stage, closing } = this;
    const { gl } = stage;
    if (now >= closing.dark) {
      stage.resize(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const layout = layoutOf(w, h);
    const shot = this.camera.shot(now, layout);
    this.render(now, layout, { ...shot, pen: { ...shot.pen, lift: Math.max(lift, shot.pen?.lift ?? smooth(TOUCH, 0, now)) } });
  }

  render(now: number, layout: Layout, shot: Shot, extra?: (view: View) => void) {
    this.scroll.render(now, layout, shot, extra);
  }
}
