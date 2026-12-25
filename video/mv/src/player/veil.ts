import { bindTexture, dropTarget, link, makeTarget, type Program, type Target } from "../../stage/src/gl.ts";
import { FULL } from "../../stage/src/grain.ts";
import { TOOTH } from "../../stage/src/scratch.ts";
import type { Stage } from "../../stage/src/stage.ts";
import { Trace } from "../../stage/src/trace.ts";
import { clamp } from "../../stage/src/track.ts";
import { flatView } from "../../stage/src/view.ts";
import type { Song } from "../song.ts";
import { lay, pen } from "./letter.ts";
import type { Safe } from "./sheet.ts";
import { goMark, holdMark, ring, songLine, type Span } from "./line.ts";

const FRAGMENT = `
${TOOTH}
in vec2 vUv;
out vec4 color;
uniform sampler2D uMarks;
uniform vec4 uBand;
void main(){
  vec2 px=gl_FragCoord.xy,p=px/uBand.z;
  float bite=tooth(p,uBand.z);
  vec2 m=texelFetch(uMarks,ivec2(px),0).rg;
  float ragged=(texture(uGrain,p/vec2(1900.,700.)+.23).r-.5)*uBand.y*2.6+(texture(uGrain,p/vec2(620.,150.)+.3).r-.5)*uBand.y*1.7;
  float edge=uBand.x-p.y+ragged;
  float speck=bite*.62+texture(uGrain,p/260.+.1).g*.38;
  float thick=clamp(edge/(uBand.y*2.6)+.42,0.,1.);
  float sooted=smoothstep(speck-.07,speck+.07,thick*1.16-.08);
  vec3 soot=vec3(.043,.039,.037)*(.5+.6*bite);
  vec3 line=vec3(.905,.900,.888)*(.95+.07*bite);
  vec3 tone=mix(soot,line,pow(m.r,.62));
  tone*=1.-.5*clamp(m.g,0.,1.);
  color=vec4(tone,max(sooted,min(1.,m.r*1.6)));
}`;

export type Bar = { top: number; song: Span; mark: Span; muted: [number, number] };

export const barOf = (w: number, h: number, tip: number, safe: Safe): Bar => {
  const side = clamp(w * 0.035, 16, 44);
  const y = safe.bottom + clamp(h * 0.046, 26, 46);
  const high = clamp(h * 0.021, 11, 19);
  const top = Math.min(y + high + 30, tip - 14);
  const size = clamp(h * 0.032, 22, 30);
  const left = Math.max(side, safe.left + 12);
  const right = w - Math.max(side, safe.right + 12);
  const mark: Span = { x: left + 8, y, wide: size * 0.86, high: size };
  const from = mark.x + mark.wide + clamp(w * 0.03, 26, 40);
  return { top, mark, song: { x: from, y, wide: right - from, high }, muted: [right, y + high + 9] };
};

type Plate = { points: WebGLTexture; count: number };
type Plates = Record<"song" | "go" | "hold" | "ring" | "loop" | "nick" | "muted", Plate>;

export type Shown = {
  rise: number;
  now: number;
  playing: boolean;
  muted: boolean;
  near: number;
  pointer?: number;
  focus?: "go" | "seek";
};

export class Veil {
  private readonly program: Program;
  private plates?: Plates;
  private bar?: Bar;
  private marks?: Target;

  constructor(
    private readonly stage: Stage,
    private readonly song: Song,
  ) {
    this.program = link(stage.gl, FULL, FRAGMENT);
  }

  compose(w: number, h: number, tip: number, safe: Safe): Bar {
    const { gl } = this.stage;
    if (this.plates) for (const plate of Object.values(this.plates)) gl.deleteTexture(plate.points);
    const bar = barOf(w, h, tip, safe);
    const traces = { song: new Trace(), go: new Trace(), hold: new Trace(), ring: new Trace(), loop: new Trace(), nick: new Trace(), muted: new Trace() };
    songLine(traces.song, this.song, bar.song, 3.3, (x) => ((x - bar.song.x) / bar.song.wide) * this.song.seconds);
    goMark(traces.go, bar.mark, 7);
    holdMark(traces.hold, bar.mark);
    const { x, y, wide, high } = bar.mark;
    ring(traces.ring, { x: x + wide * 0.45, y, wide: Math.min(46, high * 1.75), high: Math.min(46, high * 1.7) }, 2);
    ring(traces.loop, { x: 0, y, wide: 17, high: bar.song.high * 2.9 }, 5);
    for (const pass of [0, 1]) {
      traces.nick.add(pass * 0.7, y + (pass ? -1 : 1) * bar.song.high * 1.22, 1, -1e6);
      traces.nick.add(pass * 0.7 - 0.4, y + (pass ? 1 : -1) * bar.song.high * 1.16, 1, -1e6);
    }
    const word = lay("muted", 8.5, Infinity, 6);
    pen(traces.muted, word, bar.muted[0] - word.wide, bar.muted[1], { fine: 0.6 });
    this.plates = Object.fromEntries(Object.entries(traces).map(([name, trace]) => [name, { count: trace.count, points: trace.table(gl) }])) as Plates;
    return (this.bar = bar);
  }

  draw(shown: Shown, scale: number) {
    const { stage, program, bar, plates } = this;
    if (!bar || !plates || shown.rise <= 0) return;
    const { gl } = stage;
    const [w, h] = stage.size;
    const soft = 7;
    const reach = Math.min(h, Math.ceil((bar.top + soft * 5) * scale));
    if (this.marks?.width !== w || this.marks.height !== reach) {
      if (this.marks) dropTarget(gl, this.marks);
      this.marks = makeTarget(gl, w, reach, "rg");
    }
    const drop = (1 - shown.rise) * (bar.top + soft * 4);
    const put = (plate: Plate, width: number, options: { x?: number; now?: number; shade?: number; press?: number; seed?: number; live?: boolean } = {}) => {
      const { x = 0, now = 1e9, shade = 1, press = 0.2, seed = 2.3, live = false } = options;
      stage.trace.draw({ view: flatView([x * scale, -drop * scale], [0, 0], scale), size: stage.size, grain: stage.grain.texture, now, points: plate.points, first: 0, last: plate.count, line: { width, press, shade, swing: 1 }, tapered: !live, seed });
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.marks.frame);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const at = bar.song.x + clamp(shown.now / this.song.seconds) * bar.song.wide;
    put(plates.song, 0.95, { shade: 0.62, press: 0.12, live: true });
    put(plates.song, 2.5, { now: shown.now, press: 0.12, live: true });
    put(plates.nick, 2.1, { x: at });
    if (shown.pointer !== undefined) put(plates.nick, 1.1, { x: bar.song.x + shown.pointer * bar.song.wide, shade: 0.75 });
    if (shown.focus === "seek") put(plates.loop, 1.5, { x: at, seed: 7.7 });
    put(shown.playing ? plates.hold : plates.go, 1.9 + shown.near * 0.7, { press: 0.1, live: !shown.playing });
    if (shown.focus === "go") put(plates.ring, 1.5, { seed: 7.7 });
    if (shown.muted) put(plates.muted, 1.35, { press: 0.06 });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, w, reach);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program.handle);
    bindTexture(gl, program, "uMarks", 0, this.marks.texture);
    bindTexture(gl, program, "uGrain", 1, stage.grain.texture);
    gl.uniform4f(program.spot("uBand"), bar.top - drop, soft, scale, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
  }
}
