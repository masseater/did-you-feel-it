import { bindTexture, link, makeTable, type GL, type Program } from "./gl.ts";
import { BODY, HEADER, SLOTS, type Mesh } from "./figure.ts";
import type { Pose } from "./pose.ts";
import { SCRATCH, TOOTH } from "./scratch.ts";
import { sendView, VIEW, type View } from "./view.ts";

const VERTEX = `
layout(location=0) in vec4 aJoints;
layout(location=1) in vec4 aWeights;
layout(location=2) in vec4 aOffset;
layout(location=3) in vec4 aStroke;
layout(location=4) in float aPose;
layout(location=5) in float aHeft;
uniform sampler2D uPoses;
uniform float uNow;
uniform vec3 uLight;
uniform vec4 uInk;
${VIEW}
out vec2 vAcross;
out vec4 vLine;
out vec2 vSheet;
out float vShown;
flat out float vMask;
const int SLOTS=${SLOTS};
vec4 slot(int pose,int k){int i=pose*SLOTS+k;int w=textureSize(uPoses,0).x;return texelFetch(uPoses,ivec2(i%w,i/w),0);}
void main(){
  int pose=int(aPose+.5);
  vec4 h0=slot(pose,0),h1=slot(pose,1),h2=slot(pose,2);
  int kind=int(aJoints.w+.5);
  bool curve=kind>=4;if(curve)kind-=4;
  bool mask=kind>=2;if(mask)kind-=2;
  bool detail=kind==1;
  bool far=aStroke.w>5.;
  float bulge=far?aStroke.w-10.:aStroke.w;
  vec2 A=slot(pose,${HEADER}+int(aJoints.x)).xy,B=slot(pose,${HEADER}+int(aJoints.y)).xy,C=slot(pose,${HEADER}+int(aJoints.z)).xy;
  vec2 p,d,n;
  if(curve){
    vec2 up=(B-A)*10.,fore=(C-A)*10.;
    p=A+fore*aWeights.x+up*aWeights.y;
    d=fore*aWeights.z+up*aWeights.w;
    n=normalize(vec2(-d.y,d.x)+1e-6);
    n=vec2(sign(bulge)*abs(n.x),n.y);
  }else{
    p=A*aWeights.x+B*(1.-aWeights.x-aWeights.y)+C*aWeights.y;
    vec2 run=A*aWeights.z+C*aWeights.w-B*(aWeights.z+aWeights.w);
    float reach=max(length(run),.0001);vec2 t=run/reach;n=vec2(-t.y,t.x);
    p+=n*aOffset.x+t*aOffset.z;
    d=run+n*aOffset.y;
  }
  float press=uNow<h1.y?1.:exp(-(uNow-h1.y)/max(h2.x,.001));
  float weight=mix(h1.w,h1.z,press)*aHeft;
  float body=mix(h2.w,1.,press);
  vec2 lit=vec2(uLight.x*h0.w,uLight.y);
  float round_=sqrt(max(0.,1.-bulge*bulge));
  float glow=clamp(dot(n,lit)*bulge+round_*uLight.z,0.,1.);
  float wide=aStroke.y*weight;
  wide*=detail?mix(.35,1.35,glow)*body:mix(.62,1.25,glow);
  if(far)wide*=.8;
  vec2 q=h0.xy+vec2(h0.w*p.x,p.y)*h0.z;
  vec2 dir=normalize(vec2(h0.w*d.x,d.y)+1e-7);
  vec4 s=place(q),s2=place(q+dir*2.);
  vec2 along=s2.xy-s.xy;along=along/max(length(along),1e-5);
  vec2 across=vec2(-along.y,along.x);
  float scale=uZoom*s.z;
  float hw=mask?aStroke.y*h0.z*.5*scale*1.04:wide*uInk.x*.5*scale;
  float shown=1.;
  if(!mask&&hw<.55){shown=hw/.55;hw=.55;}
  float pad=mask?hw+1.:hw+2.2*max(uZoom,.8)+1.5;
  bool gone=uNow<h1.x||(detail&&body<.02);
  vShown=shown*h2.z*smoothstep(.02,.16,s.w);
  if(mask)vShown*=uInk.y*body;
  vMask=mask?1.:0.;
  vAcross=vec2(aStroke.x*pad,hw);
  vLine=vec4(aOffset.w*h0.z,aStroke.z+h2.y,uInk.z,scale);
  vSheet=q+vec2(-dir.y,dir.x)*aStroke.x*pad/scale;
  vec2 at=s.xy+across*aStroke.x*pad;
  gl_Position=gone?vec4(9,9,0,1):vec4(at/uSize*2.-1.,0,1);
}`;

const FRAGMENT = `
${TOOTH}
${SCRATCH}
in vec2 vAcross;
in vec4 vLine;
in vec2 vSheet;
in float vShown;
flat in float vMask;
out vec4 color;
void main(){
  if(vMask>.5){float a=clamp(vAcross.y+.5-abs(vAcross.x),0.,1.)*vShown;color=vec4(0,0,0,a);return;}
  color=scratch(vAcross.x,0.,vAcross.y,vShown,vSheet,vLine.x,vLine.y,vLine.z,vLine.w);
}`;

export type Exposure = {
  pose: Pose;
  x: number;
  y: number;
  size: number;
  flip?: number;
  birth: number;
  until?: number;
  bold?: number;
  thin?: number;
  fade?: number;
  body?: number;
  shade?: number;
  group?: number;
  strike?: number;
};

export class Cast {
  readonly births: number[] = [];
  readonly xs: number[] = [];
  readonly ys: number[] = [];
  readonly groups: number[] = [];
  readonly strikes: number[] = [];
  private readonly runs = new Map<number, number[]>();
  private readonly cells: number[] = [];
  private dice = 11;

  get count() {
    return this.births.length;
  }

  expose({ pose, x, y, size, flip = 1, birth, until = birth, bold = 3, thin = 1, fade = 0.12, body = 0, shade = 1, group = 0, strike = birth }: Exposure) {
    this.dice = (this.dice * 16807) % 2147483647;
    this.cells.push(x, y, size, flip, birth, until, bold, thin, fade, (this.dice / 2147483647) * 40, shade, body, 0, 0, 0, 0);
    for (let joint = 0; joint < BODY.length; joint++) this.cells.push(pose[joint * 3]!, pose[joint * 3 + 1]!, pose[joint * 3 + 2]!, 0);
    this.births.push(birth);
    this.xs.push(x);
    this.ys.push(y);
    this.groups.push(group);
    this.strikes.push(strike);
    this.runs.delete(group);
    return this.births.length - 1;
  }

  run(group: number) {
    const known = this.runs.get(group);
    if (known) return known;
    const made = [...new Set(this.strikes.filter((_, index) => this.groups[index] === group))].sort((a, b) => a - b);
    this.runs.set(group, made);
    return made;
  }

  table(gl: GL) {
    return makeTable(gl, new Float32Array(this.cells), SLOTS * 24);
  }
}

export type Ink = { width: number; veil: number; press: number };

export class CastPainter {
  private readonly program: Program;
  private readonly meshes = new Map<Mesh, { vao: WebGLVertexArrayObject; count: number }>();
  private readonly instances: WebGLBuffer;

  constructor(private readonly gl: GL) {
    this.program = link(gl, VERTEX, FRAGMENT);
    this.instances = gl.createBuffer()!;
  }

  private ready(mesh: Mesh) {
    const known = this.meshes.get(mesh);
    if (known) return known;
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
    for (let slot = 0; slot < 4; slot++) {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, mesh.stride * 4, slot * 16);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 8, 4);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);
    const made = { vao, count: mesh.indices.length };
    this.meshes.set(mesh, made);
    return made;
  }

  draw(options: { view: View; size: [number, number]; now: number; poses: WebGLTexture; grain: WebGLTexture; mesh: Mesh; which: ArrayLike<number>; heft?: ArrayLike<number>; ink: Ink; light: [number, number, number] }) {
    const { gl, program } = this;
    const { view, size, now, poses, grain, mesh, which, heft, ink, light } = options;
    if (which.length === 0) return;
    const cells = new Float32Array(which.length * 2);
    for (let index = 0; index < which.length; index++) {
      cells[index * 2] = which[index]!;
      cells[index * 2 + 1] = heft?.[index] ?? 1;
    }
    const { vao, count } = this.ready(mesh);
    gl.useProgram(program.handle);
    sendView(gl, program, view, size);
    bindTexture(gl, program, "uPoses", 0, poses);
    bindTexture(gl, program, "uGrain", 1, grain);
    gl.uniform1f(program.spot("uNow"), now);
    gl.uniform3f(program.spot("uLight"), ...light);
    gl.uniform4f(program.spot("uInk"), ink.width, ink.veil, ink.press, 0);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, cells, gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, which.length);
    gl.bindVertexArray(null);
  }
}
