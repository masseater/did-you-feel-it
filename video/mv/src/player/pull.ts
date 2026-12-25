import { bindTexture, link, type Program } from "../../stage/src/gl.ts";
import { FULL } from "../../stage/src/grain.ts";
import type { Stage } from "../../stage/src/stage.ts";
import { mix, smooth } from "../../stage/src/track.ts";

const FRAGMENT = `
in vec2 vUv;
out vec4 color;
uniform sampler2D uSheet;
uniform sampler2D uGrain;
uniform vec4 uMove;
uniform vec4 uSize;
void main(){
  float c=cos(uMove.z),s=sin(uMove.z);
  vec2 hold=vec2(0.,uSize.y*.42),d=(gl_FragCoord.xy-hold-uMove.xy)/uMove.w;
  vec2 q=vec2(d.x*c+d.y*s,d.y*c-d.x*s)+hold;
  float rough=(texture(uGrain,vec2(q.y/uSize.z/2300.,.37)).g-.5)*9.+(texture(uGrain,vec2(q.y/uSize.z/190.,.71)).r-.5)*3.;
  float inside=(uSize.x-q.x)+rough*uSize.z*uSize.w;
  float on=clamp(inside+.5,0.,1.);
  vec2 uv=1.-abs(1.-mod(q/uSize.xy,2.));
  vec3 tone=texture(uSheet,uv).rgb;
  float edge=inside/uSize.z;
  tone*=1.+.16*exp(-edge/2.4)*uSize.w;
  float far=mix(12.,120.,uSize.w)*uSize.z;
  float shade=.62*pow(clamp(1.+inside/far,0.,1.),2.2)*smoothstep(0.,.12,uSize.w);
  color=vec4(tone*on,mix(shade,1.,on));
}`;

export class Pull {
  private readonly program: Program;
  private sheet?: WebGLTexture;
  private key = "";

  constructor(private readonly stage: Stage) {
    this.program = link(stage.gl, FULL, FRAGMENT);
  }

  keep(key: string, draw: () => void) {
    if (key === this.key) return;
    const { gl } = this.stage;
    draw();
    if (this.sheet) gl.deleteTexture(this.sheet);
    this.sheet = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sheet);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, ...this.stage.size, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.key = key;
  }

  drop() {
    if (this.sheet) this.stage.gl.deleteTexture(this.sheet);
    this.sheet = undefined;
    this.key = "";
  }

  draw(gone: number, unit: number) {
    const { stage, program, sheet } = this;
    if (!sheet || gone >= 1) return;
    const { gl, size } = stage;
    const [w, h] = size;
    const raised = smooth(0, 0.35, gone);
    const run = smooth(0.12, 1, gone);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program.handle);
    bindTexture(gl, program, "uSheet", 0, sheet);
    bindTexture(gl, program, "uGrain", 1, stage.grain.texture);
    gl.uniform4f(program.spot("uMove"), -run * (w * 1.05 + 150 * unit), run * h * 0.02, 0.034 * smooth(0, 0.8, gone), mix(1, 1.012, raised));
    gl.uniform4f(program.spot("uSize"), w, h, unit, raised);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }
}
