import { CastPainter } from "./cast.ts";
import { dropTarget, makeTarget, openGL, type GL, type Target } from "./gl.ts";
import { bakeGrain } from "./grain.ts";
import { PaperPainter, type Paper } from "./paper.ts";
import { TracePainter } from "./trace.ts";
import type { View } from "./view.ts";

export class Stage {
  readonly gl: GL;
  readonly grain: Target;
  readonly cast: CastPainter;
  readonly trace: TracePainter;
  private readonly paper: PaperPainter;
  private marks: Target;
  size: [number, number];

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = openGL(canvas);
    this.grain = bakeGrain(this.gl);
    this.cast = new CastPainter(this.gl);
    this.trace = new TracePainter(this.gl);
    this.paper = new PaperPainter(this.gl);
    this.size = [canvas.width, canvas.height];
    this.marks = makeTarget(this.gl, canvas.width, canvas.height, "rg");
  }

  resize(width: number, height: number) {
    if (this.size[0] === width && this.size[1] === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.size = [width, height];
    dropTarget(this.gl, this.marks);
    this.marks = makeTarget(this.gl, width, height, "rg");
  }

  begin() {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.marks.frame);
    gl.viewport(0, 0, ...this.size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  finish(view: View, paper: Paper) {
    const { gl } = this;
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, ...this.size);
    this.paper.draw(view, this.size, this.marks.texture, this.grain.texture, paper);
  }
}
