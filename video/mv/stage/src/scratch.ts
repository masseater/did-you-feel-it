export const TOOTH = `
uniform sampler2D uGrain;
float tooth(vec2 p,float zoom){
  float l=log2(max(zoom,.02));float k=floor(l),f=l-k;float s=exp2(k)/1024.;
  return mix(texture(uGrain,p*s).a,texture(uGrain,p*s*2.).a,f);
}
`;

export const SCRATCH = `
vec4 scratch(float across,float over,float hw,float shown,vec2 sheet,float run,float seed,float press,float zoom){
  float macro=smoothstep(2.2,6.,zoom);
  float away=over>0.?length(vec2(over,across)):abs(across);
  float bite=tooth(sheet,zoom);
  float slow=texture(uGrain,vec2(run*.0011+seed*.37,seed*5.3)).g-.5;
  float fast=texture(uGrain,vec2(run*.011+seed*.71,seed*3.1)).g-.5;
  float crumb=texture(uGrain,sheet/210.+seed).g*.55+texture(uGrain,sheet/64.).b*.45-.5;
  float rough=min(zoom,4.)*.55;
  float h=hw*(1.+slow*1.1+fast*.7+crumb*macro*1.5)+(bite-.5)*rough*min(hw,1.6)*.9*(1.+macro);
  float body=clamp(h+.5-away,0.,1.);
  float skip=smoothstep(1.-press*.62,1.17-press*.62,bite*.6+(.5+fast*1.5)*.4);
  body*=1.-skip*.85;
  float drag=texture(uGrain,vec2(run*.0045+seed*.53,across/max(hw,1.)*.11+seed*7.1)).r;
  body*=1.-macro*.62*smoothstep(.50,.72,drag+(bite-.5)*.3);
  float side=step(over,0.);
  float bank=clamp((hw+1.1*max(zoom,.8)+.6-away)/(.8*max(zoom,.8)),0.,1.)*side;
  float heap=mix(bank,smoothstep(.36,.72,bank*.62+crumb*1.1+(bite-.5)*.5)*bank,macro);
  float cover=body*shown;
  float veil=max(cover,bank*.72*shown);
  return vec4(cover,heap*(1.-body)*shown,0.,veil);
}
`;
