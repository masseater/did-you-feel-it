import { lay, pen } from "../../../mv/src/player/letter.ts";
import { goMark, holdMark, ring, songLine, straight, type Span } from "../../../mv/src/player/line.ts";
import type { Safe } from "../../../mv/src/player/sheet.ts";
import { Veil } from "../../../mv/src/player/veil.ts";
import type { Song } from "../../../mv/src/song.ts";
import { bindTexture, dropTarget, makeTarget, type Target } from "../../../mv/stage/src/gl.ts";
import type { Stage } from "../../../mv/stage/src/stage.ts";
import { Trace } from "../../../mv/stage/src/trace.ts";
import { clamp } from "../../../mv/stage/src/track.ts";
import { flatView } from "../../../mv/stage/src/view.ts";
import type { Score } from "../../../trailer/src/score.ts";

const WORD = 10.4;
const SOFT = 7;
const TARGET = 44;

type Name = "song" | "go" | "hold" | "ring" | "loop" | "nick" | "back" | "under" | "title" | "muted";
type Plate = { points: WebGLTexture; count: number };
type Put = { x?: number; now?: number; shade?: number; press?: number; seed?: number; live?: true };

export type Spot = "go" | "seek" | "back";
export type Bar = { top: number; song: Span; mark: Span; back: Span };
export type Shown = { rise: number; now: number; playing: boolean; muted: boolean; near: Record<"go" | "back", number>; pointer?: number; focus?: Spot };

export class Rail {
  bar?: Bar;
  private readonly program;
  private plates?: Record<Name, Plate>;
  private marks?: Target;
  private seconds = 1;

  constructor(private readonly stage: Stage) {
    this.program = new Veil(stage, undefined as unknown as Song)["program"];
  }

  compose({ wide: w, high: h, safe, tip, score, title }: { wide: number; high: number; safe: Safe; tip: number; score: Score; title: string }) {
    const { gl } = this.stage;
    if (this.plates) for (const plate of Object.values(this.plates)) gl.deleteTexture(plate.points);
    const side = clamp(w * 0.035, 16, 44);
    const [left, right] = [Math.max(side, safe.left + 12), w - Math.max(side, safe.right + 12)];
    const y = safe.bottom + clamp(h * 0.046, 26, 46);
    const high = clamp(h * 0.021, 11, 19);
    const size = clamp(h * 0.032, 22, 30);
    const mark: Span = { x: left + 8, y, wide: size * 0.86, high: size };
    const from = mark.x + mark.wide + clamp(w * 0.03, 26, 40);
    const song: Span = { x: from, y, wide: right - from, high };
    const base = y + high + clamp(h * 0.1 - 29, 10, 21);
    const words = { back: lay("all songs", WORD, Infinity, 9), title: lay(title, WORD, Infinity, 3), muted: lay("muted", WORD, Infinity, 6) };
    const traces = Object.fromEntries((["song", "go", "hold", "ring", "loop", "nick", "back", "under", "title", "muted"] as const).map((name) => [name, new Trace()])) as Record<Name, Trace>;
    songLine(traces.song, score as unknown as Song, song, 3.3, (x) => ((x - song.x) / song.wide) * score.seconds);
    goMark(traces.go, mark, 7);
    holdMark(traces.hold, mark);
    ring(traces.ring, { x: mark.x + mark.wide * 0.45, y, wide: Math.min(46, size * 1.75), high: Math.min(46, size * 1.7) }, 2);
    ring(traces.loop, { x: 0, y, wide: 17, high: high * 2.9 }, 5);
    for (const pass of [0, 1]) {
      traces.nick.add(pass * 0.7, y + (pass ? -1 : 1) * high * 1.22, 1, -1e6);
      traces.nick.add(pass * 0.7 - 0.4, y + (pass ? 1 : -1) * high * 1.16, 1, -1e6);
    }
    pen(traces.back, words.back, mark.x, base, { fine: 0.6 });
    for (const pass of [0, 1]) straight(traces.under, mark.x - 2 + pass * 2, mark.x + words.back.wide + 4 - pass * 3, base - WORD * 0.6 - pass * 2);
    pen(traces.title, words.title, right - words.title.wide, base, { fine: 0.6 });
    pen(traces.muted, words.muted, right - words.title.wide - words.muted.wide - WORD * 2.4, base, { fine: 0.6 });
    this.plates = Object.fromEntries(Object.entries(traces).map(([name, trace]) => [name, { count: trace.count, points: trace.table(gl) }])) as Record<Name, Plate>;
    this.seconds = score.seconds;
    this.bar = { top: Math.min(base + WORD * 3.3, tip - 10), mark, song, back: { x: mark.x + words.back.wide / 2, y: base + WORD * 0.8, wide: words.back.wide + 20, high: TARGET } };
    return this.bar;
  }

  draw(shown: Shown, scale: number) {
    const { stage, program, bar, plates } = this;
    if (!bar || !plates || shown.rise <= 0) return;
    const { gl } = stage;
    const [w, h] = stage.size;
    const reach = Math.min(h, Math.ceil((bar.top + SOFT * 5) * scale));
    if (this.marks?.width !== w || this.marks.height !== reach) {
      if (this.marks) dropTarget(gl, this.marks);
      this.marks = makeTarget(gl, w, reach, "rg");
    }
    const drop = (1 - shown.rise) * (bar.top + SOFT * 4);
    const put = (name: Name, width: number, { x = 0, now = 1e9, shade = 1, press = 0.2, seed = 2.3, live }: Put = {}) => {
      const { points, count } = plates[name];
      stage.trace.draw({ view: flatView([x * scale, -drop * scale], [0, 0], scale), size: stage.size, grain: stage.grain.texture, now, points, first: 0, last: count, line: { width, press, shade, swing: 1 }, tapered: !live, seed });
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.marks.frame);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const at = bar.song.x + clamp(shown.now / this.seconds) * bar.song.wide;
    put("song", 0.95, { shade: 0.62, press: 0.12, live: true });
    put("song", 2.5, { now: shown.now, press: 0.12, live: true });
    put("nick", 2.1, { x: at });
    if (shown.pointer !== undefined) put("nick", 1.1, { x: bar.song.x + shown.pointer * bar.song.wide, shade: 0.75 });
    if (shown.focus === "seek") put("loop", 1.5, { x: at, seed: 7.7 });
    put(shown.playing ? "hold" : "go", 1.9 + shown.near.go * 0.7, { press: 0.1, ...(shown.playing ? {} : { live: true as const }) });
    if (shown.focus === "go") put("ring", 1.5, { seed: 7.7 });
    put("back", 1.5 + shown.near.back * 0.6, { press: 0.06 });
    if (shown.focus === "back") put("under", 1.5, { seed: 7.7 });
    put("title", 1.45, { press: 0.06, shade: 0.8 });
    if (shown.muted) put("muted", 1.45, { press: 0.06, shade: 0.8 });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, w, reach);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program.handle);
    bindTexture(gl, program, "uMarks", 0, this.marks.texture);
    bindTexture(gl, program, "uGrain", 1, stage.grain.texture);
    gl.uniform4f(program.spot("uBand"), bar.top - drop, SOFT, scale, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
  }
}
