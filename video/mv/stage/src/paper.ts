import { bindTexture, link, type GL, type Program } from "./gl.ts";
import { FULL } from "./grain.ts";
import { TOOTH } from "./scratch.ts";
import { sendView, VIEW, type View } from "./view.ts";

const FRAGMENT = `
${VIEW}
${TOOTH}
in vec2 vUv;
out vec4 color;
uniform sampler2D uMarks;
uniform vec4 uEdge;
uniform vec4 uAsh;
uniform vec4 uFront;
uniform vec4 uNeedle;
uniform vec4 uFlex;
uniform vec4 uLamp;
uniform vec4 uGlaze;
uniform vec4 uTide;
uniform vec4 uLayer;
uniform vec2 uSides;

const vec3 PAPER=vec3(.905,.900,.888);
const vec3 SOOT=vec3(.043,.039,.037);

vec4 unplace(vec2 px){
  vec2 s=(px-uTip)/uZoom;
  if(uDrum.x<=0.)return vec4(uAt+s,1.,1.);
  s+=uAnchor;
  float R=uDrum.x,D=uDrum.w,c=cos(uDrum.z),n=sin(uDrum.z);
  float z0=D*c,z1=s.y*n-D*c;
  float A=s.x*s.x+z1*z1,B=z0*z1,C=z0*z0-R*R,q=B*B-A*C;
  if(q<0.)return vec4(0.);
  float l=(-B-sqrt(q))/A;
  float x=s.x*l,z=z0+z1*l,y=s.y*l*c-D*(1.-l)*n;
  return vec4(uAt.x+(atan(x,z)-uDrum.y)*R,uAt.y+y,z/R,clamp(q/max(fwidth(q),1e-9)+.5,0.,1.));
}

vec3 bare(vec2 p,float bite,float macro){
  float wide=texture(uGrain,p/2600.+.17).g-.5;
  float fibre=texture(uGrain,p/700.).b-.5;
  float hair=texture(uGrain,p/190.+.4).b-.5;
  return PAPER*(1.+wide*.045+fibre*.06+hair*.34*macro+(bite-.5)*(.05+.07*macro))-vec3(0.,.002,.006)*wide;
}

vec3 dusted(vec2 p,float bite,vec3 under,float rim,float macro){
  float sag=(texture(uGrain,p/vec2(7300.,5200.)).g-.5)*150.;
  vec2 q=vec2(p.x,p.y+sag);
  float lane=texture(uGrain,vec2(q.x/9100.+.13,q.y/2900.)).r-.5;
  float lick=texture(uGrain,q/vec2(3300.,560.)+vec2(.31,.73)).r-.5;
  float hairs=texture(uGrain,q/vec2(1500.,118.)+vec2(.61,.17)).r-.5;
  float drift=texture(uGrain,p/4100.+vec2(.6,.2)).g-.5;
  float fibre=texture(uGrain,p/520.+vec2(.2,.4)).b;
  float sheer=.42+lane*1.25+lick*.95+hairs*.5+drift*.7;
  float haze=smoothstep(.40,1.,sheer);
  float thin=haze*.2+rim*(.42+drift*.9);
  float speck=bite*.72+fibre*.28;
  float pin=smoothstep(.93-thin*1.05,.985-thin*.65,speck);
  vec3 soot=SOOT*(.62+.55*bite+.5*haze);
  soot+=vec3(.036,.0345,.0325)*haze*haze*(.45+fibre*.9);
  soot*=1.+hairs*.5*haze;
  if(macro>0.){
    float clump=texture(uGrain,p/88.+.3).g*.6+texture(uGrain,p/33.).g*.4;
    float weave=texture(uGrain,p/170.+vec2(.7,.1)).b;
    float relief=texture(uGrain,p/88.+vec2(.3-.0032,.3+.0032)).g-texture(uGrain,p/88.+vec2(.3+.0032,.3-.0032)).g;
    soot*=1.+macro*((clump-.5)*1.5+(weave-.5)*1.3+relief*7.);
    pin=max(pin,macro*smoothstep(.80,.90,weave*.62+bite*.4)*.55);
  }
  return mix(soot,under,clamp(pin*(.22+thin*1.5),0.,1.));
}

float bar(vec2 q,vec2 a,vec2 b,float ra,float rb,out float u,out float v){
  vec2 ab=b-a;u=clamp(dot(q-a,ab)/dot(ab,ab),0.,1.);vec2 d=q-a-ab*u;float r=mix(ra,rb,u);
  v=dot(d,normalize(vec2(-ab.y,ab.x)))/r;return length(d)-r;
}

vec3 needled(vec2 px,vec3 tone,float ground){
  if(uNeedle.w<=0.)return tone;
  float s=uNeedle.y;
  vec2 q=(px-uTip)/s;
  float lift=uNeedle.z;
  float c=cos(uNeedle.x),n=sin(uNeedle.x);
  vec2 bend=vec2(27.,15.5);
  vec2 far=bend+vec2(c,n)*1500.;
  far.y+=uFlex.x;
  float bow=uFlex.y*4.*clamp((q.x-bend.x)/700.,0.,1.)*clamp(1.-(q.x-bend.x)/700.,0.,1.);
  q.y-=bow;
  float u,v,u2,v2;
  vec2 throw_=vec2(-9.-lift*26.,-15.-lift*44.);
  float a=bar(q-throw_,bend,far,2.7,6.2,u,v);
  float soft=3.5+u*46.+lift*26.;
  float dark=1.-smoothstep(-soft*.4,soft,a);
  float b=bar(q-throw_*.42-vec2(0.,-lift*20.),vec2(0.),bend,.35,2.7,u2,v2);
  dark=max(dark,1.-smoothstep(-1.6,3.+lift*14.,b));
  tone*=1.-dark*(.62-.2*min(lift,1.))*uNeedle.w*ground;
  float e=1./s;
  float shaft=bar(q-vec2(0.,lift*9.),bend,far,2.7,6.2,u,v);
  float tip=bar(q-vec2(0.,lift*9.),vec2(0.),bend,.35,2.7,u2,v2);
  bool onTip=tip<shaft;
  float body=min(shaft,tip);
  float w=onTip?v2:v;
  float along=onTip?u2*.02:.02+u;
  float brush=texture(uGrain,vec2(along*2.6,w*.16+.3)).r*.6+texture(uGrain,vec2(along*21.,w*.05+.7)).a*.4;
  float pit=texture(uGrain,vec2(along*9.,w*.3)).g;
  float bright=exp(-pow((w-.42)*3.4,2.))*.62+exp(-pow((w+.55)*5.,2.))*.12;
  vec3 steel=vec3(.082,.080,.078)*(.7+brush*.6)*(.8+pit*.4)+vec3(.80,.79,.765)*bright*(.72+brush*.5);
  float haze=max(e*.6,(onTip?0.:u*3.4)*smoothstep(1.5,4.,s));
  return mix(tone,steel,(1.-smoothstep(-haze,haze,body))*uNeedle.w);
}

void main(){
  vec2 px=gl_FragCoord.xy;
  vec4 on=unplace(px);
  vec2 p=on.xy;
  float zoom=uZoom;
  float macro=smoothstep(2.2,6.,zoom);
  float bite=tooth(p,zoom);
  vec2 m=texelFetch(uMarks,ivec2(px),0).rg;
  ivec2 lean=ivec2(1+int(macro*1.5));
  vec2 slope=texelFetch(uMarks,ivec2(px)+ivec2(-lean.x,lean.y),0).rg-texelFetch(uMarks,ivec2(px)+ivec2(lean.x,-lean.y),0).rg;
  bool white=uAsh.x>=1.&&uAsh.y<=0.&&uTide.w<=0.&&uLayer.x<=0.;
  bool pale=uAsh.x>0.||uLayer.x>0.||uFront.w>0.;
  float sooted=1.;
  vec3 dark=vec3(0.),light=vec3(0.);
  if(!white){
  vec3 raw=bare(p,bite,macro);
  float ragged=(texture(uGrain,p/vec2(1900.,700.)).r-.5)*uEdge.z*2.4+(texture(uGrain,p/vec2(620.,150.)+.3).r-.5)*uEdge.z*1.3;
  float edge=min(min(p.y-uEdge.x,uEdge.y-p.y),min(p.x-uSides.x,uSides.y-p.x))+ragged;
  float rim=exp(-max(edge,0.)/uEdge.z);
  float speck=bite*.62+texture(uGrain,p/260.+.1).g*.38;
  float thick=clamp(edge/(uEdge.z*2.6)+.42,0.,1.);
  sooted=edge>uEdge.z*3.?1.:smoothstep(speck-.07,speck+.07,thick*1.16-.08);
  dark=dusted(p,bite,raw,rim,macro);
  vec3 line=raw*(.97+.05*bite);
  dark=mix(dark,line,pow(m.r,uEdge.w));
  dark*=1.-.5*clamp(m.g,0.,1.)*(1.-macro*.5);
  dark+=vec3(.05,.049,.047)*(slope.r*(1.-m.r*.5)+slope.g*macro*1.1);
  dark=mix(raw*(1.-.10*m.r),dark,sooted);
  }
  if(pale){

  float blown=texture(uGrain,vec2(p.x/5200.+.4,p.y/1300.+.2)).r*.6+texture(uGrain,vec2(p.x/2100.,p.y/330.)).r*.4;
  float cloud=texture(uGrain,p/3300.+.4).g;
  vec3 snow=vec3(.862,.868,.868)*(1.+(texture(uGrain,p/700.).b-.5)*.07+(bite-.5)*.05+(cloud-.5)*.10);
  float film=smoothstep(.52,.80,blown);
  int reach=int(clamp(zoom*1.6,1.,5.)+.5);
  vec2 rise=texelFetch(uMarks,ivec2(px)-ivec2(reach),0).rg-texelFetch(uMarks,ivec2(px)+ivec2(reach),0).rg;
  snow*=1.+(rise.r*.10+rise.g*.05)*(1.-m.r);
  snow*=1.-.17*film*(.6+bite*.8);
  float heap=mix(smoothstep(.40,.54,pow(m.r,.8)*.94+(bite-.5)*.5)*step(.015,m.r),clamp(pow(m.r,.72)*1.08,0.,1.),smoothstep(.75,.4,zoom));
  float spill=smoothstep(.60,.86,m.g*.55+(bite-.5)*.9+.12)*.5*step(.03,m.g);
  float loose=smoothstep(.86-.12*film,.97-.1*film,bite*.74+cloud*.34)*.8;
  light=mix(snow,vec3(.078,.073,.072)*(.85+.4*bite),clamp(max(heap,max(spill,loose)),0.,1.));
  }

  float ash=uAsh.x;
  if(uLayer.x>0.){
    float wavy=(texture(uGrain,p/vec2(5200.,2300.)+.2).r-.5)*190.+(texture(uGrain,p/vec2(1300.,420.)).r-.5)*110.;
    float v=-(p.y+uLayer.y/uLayer.x*p.x)+630.+wavy;
    float s=floor(v/uLayer.y)*uLayer.x+p.x+(texture(uGrain,p/vec2(900.,2600.)+.6).r-.5)*900.;
    float dust=clamp((bite*.5+texture(uGrain,p/900.+.3).g*.5-.2)*1.6,0.,1.);
    float lies=smoothstep(uLayer.z-60.,uLayer.z+60.,s+(dust-.5)*260.)*(1.-smoothstep(uLayer.w-700.,uLayer.w+500.,s+(dust-.5)*900.));
    float cut_=abs(fract(v/uLayer.y+.5)-.5)*uLayer.y;
    ash=max(ash,smoothstep(dust*.5+.2,dust*.5+.34,lies*(1.-.35*exp(-cut_/26.))))*sooted;
  }
  float down=uAsh.y;
  if(uTide.w>0.){
    float drift=(texture(uGrain,p/vec2(2900.,1700.)+.7).r-.5)*70.+(texture(uGrain,p/vec2(700.,300.)).r-.5)*34.;
    down=max(down,clamp((uTide.x-uTide.y*p.x-p.y+drift)/uTide.z+.5,0.,1.));
  }
  if(down>0.){
    float grain=clamp((bite*.52+texture(uGrain,p/900.+.3).g*.30+texture(uGrain,p/3700.+.8).g*.38-.26)*1.32,0.,1.);
    ash*=1.-smoothstep(grain-.05,grain+.05,down*1.14-.07);
  }
  if(uFront.w>0.){
    float d=length((p-uFront.xy)*vec2(1.,1.15));
    float ang=atan(p.y-uFront.y,p.x-uFront.x);
    float jag=(texture(uGrain,vec2(ang*.6,.37)).g-.5)*.9+(texture(uGrain,vec2(ang*2.1,d/5200.)).r-.5)*.7+(texture(uGrain,p/900.).r-.5)*.3;
    ash=max(ash,1.-smoothstep(uFront.z*(.86+jag*.5),uFront.z*(1.+jag*.5)+uFront.w,d+(bite-.5)*uFront.w*1.4));
  }
  vec3 tone=mix(dark,light,ash);
  if(uDrum.x>0.){
    float z=clamp(on.z,0.,1.);float x=sqrt(max(0.,1.-z*z))*sign(p.x-uAt.x+uDrum.y*uDrum.x);
    float shade=uLamp.x+(1.-uLamp.x)*clamp(x*uLamp.y+z*uLamp.z,0.,1.2);
    tone*=shade;
    tone=mix(vec3(uLamp.w),tone,on.w);
  }
  if(uGlaze.w>0.){
    float coat=texture(uGrain,p/vec2(3100.,1900.)).g;
    float far=uGlaze.y;
    float flow=smoothstep(uGlaze.x-60.-far*200.,uGlaze.x+30.+far*200.,p.x+(coat-.5)*220.+(texture(uGrain,p/900.).r-.5)*50.+far*((texture(uGrain,p/vec2(21000.,9000.)).g-.5)*5200.+(texture(uGrain,p/vec2(5200.,3100.)).g-.5)*900.));
    float pool=exp(-pow((p.x-uGlaze.x)/(500.+far*1400.),2.));
    vec3 amber=mix(vec3(1.),vec3(.965,.845,.60),.72+.4*coat+.25*pool);
    vec3 wet=tone*amber+vec3(.026,.017,.006)*(.8+coat);
    tone=mix(tone,wet,flow*uGlaze.w);
  }
  tone=needled(px,tone,uDrum.x>0.?on.w:1.);
  uint h=uint(px.x)*0x8da6b343U^uint(px.y)*0xd8163841U;h^=h>>13;h*=0x5bd1e995U;h^=h>>15;
  tone+=(float(h&0xffffU)/65535.-.5)/255.*1.4;
  color=vec4(clamp(tone,0.,1.),1.);
}`;

export type Paper = {
  bottom: number;
  top: number;
  soft: number;
  ash: number;
  fall?: number;
  gain?: number;
  front?: { x: number; y: number; radius: number; soft: number };
  needle: { angle: number; scale: number; lift: number; show: number; flex?: [number, number] };
  lamp?: [number, number, number, number];
  glaze?: { x: number; show: number; far?: number };
  tide?: { level: number; slope: number; soft: number };
  layer?: { around: number; pitch: number; from: number; to: number };
  sides?: [number, number];
};

export class PaperPainter {
  private readonly program: Program;

  constructor(private readonly gl: GL) {
    this.program = link(gl, FULL, FRAGMENT);
  }

  draw(view: View, size: [number, number], marks: WebGLTexture, grain: WebGLTexture, paper: Paper) {
    const { gl, program } = this;
    gl.useProgram(program.handle);
    sendView(gl, program, view, size);
    bindTexture(gl, program, "uMarks", 0, marks);
    bindTexture(gl, program, "uGrain", 1, grain);
    gl.uniform4f(program.spot("uEdge"), paper.bottom, paper.top, paper.soft, paper.gain ?? 0.66);
    gl.uniform4f(program.spot("uAsh"), paper.ash, paper.fall ?? 0, 0, 0);
    const front = paper.front;
    gl.uniform4f(program.spot("uFront"), front?.x ?? 0, front?.y ?? 0, front?.radius ?? 0, front ? front.soft : 0);
    const { angle, scale, lift, show, flex = [0, 0] } = paper.needle;
    gl.uniform4f(program.spot("uNeedle"), angle, scale, lift, show);
    gl.uniform4f(program.spot("uFlex"), flex[0], flex[1], 0, 0);
    gl.uniform4f(program.spot("uLamp"), ...(paper.lamp ?? [0.3, -0.35, 0.95, 0.018]));
    gl.uniform4f(program.spot("uGlaze"), paper.glaze?.x ?? 0, paper.glaze?.far ?? 0, 0, paper.glaze?.show ?? 0);
    gl.uniform4f(program.spot("uTide"), paper.tide?.level ?? 0, paper.tide?.slope ?? 0, paper.tide?.soft ?? 1, paper.tide ? 1 : 0);
    gl.uniform4f(program.spot("uLayer"), paper.layer?.around ?? 0, paper.layer?.pitch ?? 1, paper.layer?.from ?? 0, paper.layer?.to ?? 0);
    gl.uniform2f(program.spot("uSides"), ...(paper.sides ?? [-1e9, 1e9]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
