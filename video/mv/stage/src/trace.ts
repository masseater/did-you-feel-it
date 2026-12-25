import { bindTexture, link, makeTable, type GL, type Program } from "./gl.ts";
import { SCRATCH, TOOTH } from "./scratch.ts";
import { sendView, VIEW, type View } from "./view.ts";

const VERTEX = `
uniform sampler2D uPoints;
uniform float uNow;
uniform float uFirst;
uniform float uStep;
uniform vec4 uLine;
uniform vec4 uLive;
uniform vec4 uAge;
${VIEW}
out vec4 vPlace;
out vec4 vLine;
out vec2 vSheet;
out float vShown;
vec4 spot(int i){int w=textureSize(uPoints,0).x;return texelFetch(uPoints,ivec2(i%w,i/w),0);}
vec2 sheet(vec4 p){
  if(uLive.w>.5)return p.xy;
  float ease=uLive.y>0.&&p.w>=uLive.x?smoothstep(0.,uLive.y,abs(p.x-uAt.x)):1.;
  return vec2(p.x,p.y+p.z*ease*uLine.y);
}
void main(){
  int s=int(uStep+.5);
  int i=int(uFirst+.5)+gl_InstanceID*s;
  vec4 a=spot(i),b=spot(i+s);
  bool gone=a.w>uNow||a.y>1e8||b.y>1e8;
  if(b.w>uNow)b=mix(a,b,(uNow-a.w)/max(b.w-a.w,1e-6));
  vec2 pa=sheet(a),pb=sheet(b);
  vec4 sa=place(pa),sb=place(pb);
  bool head=(gl_VertexID&2)==0;
  float side=(gl_VertexID&1)==0?-1.:1.;
  vec2 line=sb.xy-sa.xy;
  float reach=length(line);
  vec2 d=reach>1e-4?line/reach:vec2(1.,0.);
  vec2 n=vec2(-d.y,d.x);
  vec4 here=head?sa:sb;vec2 on=head?pa:pb;
  float scale=uZoom*here.z;
  float age=max(0.,uNow-(head?a.w:b.w));
  float wide=uLine.x*(uAge.x>0.?mix(uAge.y,1.,exp(-age/uAge.x)):1.);
  if(uLive.w>.5)wide*=head?a.z:b.z;
  float hw=wide*.5*scale,shown=1.;
  if(hw<.55){shown=hw/.55;hw=.55;}
  float pad=hw+2.2*max(uZoom,.8)+1.5;
  float cap=hw+1.;
  vShown=shown*uLine.w*smoothstep(.02,.16,here.w);
  vPlace=vec4(head?-cap:reach+cap,side*pad,reach,hw);
  vLine=vec4(on.x+on.y*.3,uLive.z,uLine.z,scale);
  vSheet=on+(n*side*pad+d*(head?-cap:cap))/scale;
  vec2 at=here.xy+n*side*pad+d*(head?-cap:cap);
  gl_Position=gone||sa.w<.02?vec4(9,9,0,1):vec4(at/uSize*2.-1.,0,1);
}`;

const FRAGMENT = `
${TOOTH}
${SCRATCH}
in vec4 vPlace;
in vec4 vLine;
in vec2 vSheet;
in float vShown;
out vec4 color;
void main(){color=scratch(vPlace.y,max(-vPlace.x,vPlace.x-vPlace.z),vPlace.w,vShown,vSheet,vLine.x,vLine.y,vLine.z,vLine.w);}`;

const GAP = 1e9;

export class Trace {
  readonly births: number[] = [];
  private readonly cells: number[] = [];

  get count() {
    return this.births.length;
  }

  add(x: number, base: number, wave: number, birth: number) {
    this.cells.push(x, base, wave, birth);
    this.births.push(birth);
  }

  lift(cells = 1) {
    const last = this.births.at(-1) ?? 0;
    for (let cell = 0; cell < cells; cell++) {
      this.cells.push(0, GAP, 0, last);
      this.births.push(last);
    }
  }

  upTo(now: number) {
    let low = 0;
    let high = this.births.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.births[mid]! <= now) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  table(gl: GL) {
    this.lift();
    this.lift();
    this.lift();
    return makeTable(gl, new Float32Array(this.cells), 1024);
  }
}

export type Line = { width: number; swing?: number; press: number; shade: number; fade?: number; thin?: number };

export class TracePainter {
  private readonly program: Program;
  private readonly vao: WebGLVertexArrayObject;

  constructor(private readonly gl: GL) {
    this.program = link(gl, VERTEX, FRAGMENT);
    this.vao = gl.createVertexArray()!;
  }

  draw(options: { view: View; size: [number, number]; now: number; points: WebGLTexture; grain: WebGLTexture; first: number; last: number; step?: number; line: Line; soft?: number; liveSince?: number; seed?: number; tapered?: boolean; flat?: boolean }) {
    const { gl, program } = this;
    const { view, size, now, points, grain, last, step = 1, line, soft = 0, liveSince = -1e6, seed = 1.7, tapered = false, flat = false } = options;
    const first = Math.floor(options.first / step) * step;
    const count = Math.ceil((last - first) / step);
    if (count <= 0) return;
    gl.useProgram(program.handle);
    sendView(gl, program, view, size);
    bindTexture(gl, program, "uPoints", 0, points);
    bindTexture(gl, program, "uGrain", 1, grain);
    gl.uniform1f(program.spot("uNow"), now);
    gl.uniform1f(program.spot("uFirst"), first);
    gl.uniform1f(program.spot("uStep"), step);
    gl.uniform4f(program.spot("uLine"), line.width, line.swing ?? 0, line.press, line.shade);
    gl.uniform4f(program.spot("uLive"), liveSince, soft, seed, tapered ? 1 : 0);
    gl.uniform4f(program.spot("uAge"), line.fade ?? 0, line.thin ?? 1, 0, 0);
    gl.bindVertexArray(this.vao);
    if (flat) gl.blendEquation(gl.MAX);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    if (flat) gl.blendEquation(gl.FUNC_ADD);
    gl.bindVertexArray(null);
  }
}
