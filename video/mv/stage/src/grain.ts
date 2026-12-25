import { link, makeTarget, type GL, type Target } from "./gl.ts";

const BAKE = `
in vec2 vUv;
out vec4 color;
uniform float uSide;
uint mixed(uint x){x^=x>>16;x*=0x7feb352dU;x^=x>>15;x*=0x846ca68bU;x^=x>>16;return x;}
float hash(ivec2 p,uint s){return float(mixed(uint(p.x)*0x8da6b343U^uint(p.y)*0xd8163841U^s*0xcb1ab31fU)>>8)/16777215.;}
vec2 slope(ivec2 p,uint s){float a=hash(p,s)*6.2831853;return vec2(cos(a),sin(a));}
float swirl(vec2 p,ivec2 n,uint s){
  vec2 f=fract(p);ivec2 i=ivec2(floor(p));
  ivec2 a=((i%n)+n)%n,b=((i+1)%n+n)%n;
  vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  float v00=dot(slope(a,s),f),v10=dot(slope(ivec2(b.x,a.y),s),f-vec2(1,0)),v01=dot(slope(ivec2(a.x,b.y),s),f-vec2(0,1)),v11=dot(slope(b,s),f-vec2(1,1));
  return mix(mix(v00,v10,u.x),mix(v01,v11,u.x),u.y)*1.5;
}
float layers(vec2 uv,ivec2 n,int count,uint s,float keep){
  float v=0.,a=1.,sum=0.;
  for(int k=0;k<count;k++){v+=a*swirl(uv*vec2(n),n,s+uint(k)*17U);sum+=a;a*=keep;n*=2;}
  return v/sum;
}
void main(){
  vec2 uv=vUv;
  vec2 bend=vec2(layers(uv,ivec2(3,5),3,5U,.5),layers(uv,ivec2(4,3),3,9U,.5));
  vec2 lick=uv+bend*vec2(.05,.012);
  float flame=layers(lick,ivec2(2,18),5,21U,.62);
  float passes=layers(uv+bend*vec2(.02,.004),ivec2(1,40),3,33U,.55);
  float cloud=layers(uv+bend*.06,ivec2(4,4),6,41U,.55);
  float weave=layers(uv+bend*.01,ivec2(52,44),4,57U,.7);
  float hair=0.;
  for(int k=0;k<4;k++){
    vec2 q=uv;ivec2 n=k==0?ivec2(14,190):k==1?ivec2(190,12):k==2?ivec2(24,150):ivec2(140,20);
    if(k>1)q=fract(vec2(uv.x+uv.y,uv.y-uv.x+1.));
    hair=max(hair,1.-abs(swirl(q*vec2(n),n,71U+uint(k)))*7.);
  }
  ivec2 cell=ivec2(uv*uSide);
  float speck=hash(cell,91U);
  float tooth=clamp(.5+.62*layers(uv,ivec2(190),3,83U,.75),0.,1.)*.62+speck*.38;
  color=vec4(clamp(.5+flame*.62+passes*.25,0.,1.),clamp(.5+cloud*.75,0.,1.),clamp(.5+weave*.5+max(hair,0.)*.16,0.,1.),tooth);
}`;

export const FULL = `
out vec2 vUv;
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,0,1);}
`;

export const bakeGrain = (gl: GL, side = 1024): Target => {
  const program = link(gl, FULL, BAKE);
  const target = makeTarget(gl, side, side, "rgba", { repeat: true, mips: true });
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
  gl.viewport(0, 0, side, side);
  gl.useProgram(program.handle);
  gl.uniform1f(program.spot("uSide"), side);
  gl.disable(gl.BLEND);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindTexture(gl.TEXTURE_2D, target.texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.deleteProgram(program.handle);
  return target;
};
