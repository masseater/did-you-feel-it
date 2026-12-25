import { bindTexture, link, type GL, type Program } from "../../mv/stage/src/gl.ts";
import { project, type View } from "../../mv/stage/src/view.ts";

export type Bounds = { left: number; right: number; top: number; foot: number };

const FLAT = `
in vec2 aAt;
uniform vec2 uSize;
void main(){gl_Position=vec4(aAt/uSize*2.-1.,0,1);}`;

const BLACK = `
out vec4 color;
uniform float uTone;
void main(){color=vec4(vec3(uTone),1.);}`;

const FULL = `
out vec2 vUv;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vUv=1.-p;gl_Position=vec4(p*2.-1.,0,1);}`;

const TURNED = `
in vec2 vUv;
out vec4 color;
uniform sampler2D uSeen;
void main(){color=vec4(texture(uSeen,vUv).rgb,1.);}`;

const STEPS = 48;

export class Outside {
  private readonly black: Program;
  private readonly turned: Program;
  private readonly buffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly bare: WebGLVertexArrayObject;
  private seen: { texture: WebGLTexture; w: number; h: number } | undefined;

  constructor(private readonly gl: GL) {
    this.black = link(gl, FLAT, BLACK);
    this.turned = link(gl, FULL, TURNED);
    this.buffer = gl.createBuffer()!;
    this.vao = gl.createVertexArray()!;
    this.bare = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const spot = gl.getAttribLocation(this.black.handle, "aAt");
    gl.enableVertexAttribArray(spot);
    gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  private fill(points: number[], size: [number, number], tone: number) {
    const { gl, black } = this;
    gl.useProgram(black.handle);
    gl.uniform2f(black.spot("uSize"), ...size);
    gl.uniform1f(black.spot("uTone"), tone);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, points.length / 2);
    gl.bindVertexArray(null);
  }

  void(view: View, size: [number, number], tone: number, edge: Bounds) {
    const [w, h] = size;
    if (view.drum <= 0) {
      const [left, low] = project(view, edge.left, edge.foot);
      const [right, high] = project(view, edge.right, edge.top);
      const box = (x0: number, y0: number, x1: number, y1: number) => x1 > x0 && y1 > y0 && this.fill([x0, y0, x1, y0, x0, y1, x1, y1], size, tone);
      box(0, 0, Math.min(w, left), h);
      box(Math.max(0, right), 0, w, h);
      box(0, 0, w, Math.min(h, low));
      box(0, Math.max(0, high), w, h);
      return;
    }
    const half = view.drum * Math.acos(view.drum / view.reach);
    const middle = view.at[0] - view.turn * view.drum;
    for (const [level, far] of [[edge.top, h + 4], [edge.foot, -4]] as const) {
      const rim = Array.from({ length: STEPS + 1 }, (_, index) => project(view, middle - half + (2 * half * index) / STEPS, level));
      if (rim.every((spot) => (far > 0 ? spot[1] > h : spot[1] < 0))) continue;
      const [first, last] = [rim[0]!, rim.at(-1)!];
      const whole = [[first[0] - 60, first[1]] as const, ...rim, [last[0] + 60, last[1]] as const];
      this.fill(whole.flatMap(([x, y]) => [x, y, x, far > 0 ? Math.max(far, y) : Math.min(far, y)]), size, tone);
    }
  }

  turn(size: [number, number]) {
    const { gl, turned } = this;
    const [w, h] = size;
    if (!this.seen || this.seen.w !== w || this.seen.h !== h) {
      if (this.seen) gl.deleteTexture(this.seen.texture);
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.seen = { texture, w, h };
    }
    gl.useProgram(turned.handle);
    bindTexture(gl, turned, "uSeen", 0, this.seen.texture);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0);
    gl.bindVertexArray(this.bare);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}

