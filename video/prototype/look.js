const query = new URLSearchParams(location.search);
const W = Number(query.get("w") ?? 1920);
const H = Number(query.get("h") ?? 1080);
const scene = query.get("scene") ?? "walk";
const ash = query.get("ash") === "1" ? 1 : 0;
const canvas = document.getElementById("c");
canvas.width = W;
canvas.height = H;
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });

const NOISE = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+17.1;a*=.5;}return v;}
`;
const compile = (vertex, fragment) => {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, "#version 300 es\nprecision highp float;\n" + source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
};

const strokeProgram = compile(
  `layout(location=0) in vec2 corner;layout(location=1) in vec4 line;layout(location=2) in vec4 form;
  uniform vec2 size;out vec2 place;flat out vec4 ends;flat out vec4 shape;
  void main(){vec2 a=line.xy,b=line.zw;float pad=max(form.x,form.y)*2.6+3.;vec2 along=b-a;float len=length(along);vec2 dir=len>.001?along/len:vec2(1,0);vec2 side=vec2(-dir.y,dir.x);
  vec2 p=mix(a-dir*pad,b+dir*pad,corner.x)+side*pad*(corner.y*2.-1.);place=p;ends=line;shape=form;gl_Position=vec4(p/size*2.-1.,0,1);gl_Position.y*=-1.;}`,
  NOISE + `in vec2 place;flat in vec4 ends;flat in vec4 shape;out vec4 color;
  void main(){vec2 a=ends.xy,b=ends.zw;vec2 ab=b-a;float len2=max(dot(ab,ab),.0001);float t=clamp(dot(place-a,ab)/len2,0.,1.);
  float dist=length(place-a-ab*t);float w=mix(shape.x,shape.y,t);float len=sqrt(len2);
  float grit=noise(vec2(t*len*.22+shape.w*91.,dot(place-a,vec2(-ab.y,ab.x))/len*.9+shape.w*37.));
  float wobble=(noise(vec2(t*len*.08+shape.w*13.,shape.w*7.))-.5)*w*.5;
  float cover=1.-smoothstep(w-.75+wobble,w+.65+wobble,dist);
  cover*=smoothstep(.98-shape.z*1.1,1.12-shape.z*.9,grit+.28);
  float pile=(1.-smoothstep(w,w*2.2+2.2,dist))*shape.z;
  color=vec4(cover,pile,0,1);}`,
);
const sheetProgram = compile(
  `layout(location=0) in vec2 corner;out vec2 uv;void main(){uv=corner;gl_Position=vec4(corner*2.-1.,0,1);}`,
  NOISE + `in vec2 uv;uniform sampler2D marks;uniform vec2 size;uniform float ash;uniform float scroll;uniform float curve;uniform float top;uniform float bottom;uniform float side;uniform vec2 tip;out vec4 color;
  float arm(vec2 q,vec2 a,vec2 b,float r0,float r1){vec2 ab=b-a;float t=clamp(dot(q-a,ab)/dot(ab,ab),0.,1.);return length(q-a-ab*t)-mix(r0,r1,t);}
  vec2 mark(vec2 p){return texture(marks,p/size).rg;}
  void main(){
    vec2 p=vec2(uv.x,uv.y)*size;vec2 sheet=vec2(p.x+scroll,size.y-p.y);
    vec2 here=mark(p);
    float fibre=noise(sheet*vec2(.31,.42)+noise(sheet*.07)*6.)*.45+noise(sheet*1.3)*.4+noise(vec2(sheet.x*.09,sheet.y*.8))*.15;
    float tooth=noise(sheet*.85);
    float flame=fbm(vec2(sheet.x*.0016,sheet.y*.0042)+3.*fbm(sheet*.0011));
    float drift=fbm(sheet*.011);
    vec3 paper=vec3(.905,.9,.888)*(.955+.06*fibre)-vec3(.018,.02,.026)*fbm(sheet*.004);
    float edge=min(min(sheet.y-top,bottom-sheet.y),min(p.x-side,size.x-side-p.x));
    float band=fbm(vec2(sheet.x*.0007+4.,sheet.y*.016))*.6+fbm(vec2(sheet.x*.0022,sheet.y*.05+9.))*.4;
    float tongue=fbm(vec2(sheet.x*.0032,sheet.y*.0055)+2.2*fbm(vec2(sheet.x*.0018,sheet.y*.003)));
    float wipe=smoothstep(.64,.78,fbm(vec2(sheet.x*.0011-3.,sheet.y*.0021+7.)))*smoothstep(.3,.7,noise(vec2(sheet.x*.004,sheet.y*.11)));
    float thin=.014+.13*smoothstep(.40,.78,band)*(.35+.65*tongue)+.15*smoothstep(.50,.82,tongue)+.16*wipe;
    thin+=exp(-max(edge,0.)*.028)*.55*(.55+.9*fbm(sheet*vec2(.006,.02)));
    float reveal=smoothstep(1.-thin*1.9,1.12-thin*.9,tooth*.62+noise(sheet*2.1)*.38);
    vec3 soot=vec3(.043,.039,.037)*(.8+.5*tooth);
    soot=mix(soot,paper,clamp(thin*.55+reveal*thin*2.4,0.,1.));
    soot=mix(paper*.97,soot,smoothstep(-1.5,1.5,edge));
    vec2 lit=mark(p+vec2(-1.6,1.6))-mark(p+vec2(1.6,-1.6));
    vec3 dark=mix(soot,paper,here.r*(.9+.1*tooth));
    dark*=1.-.55*clamp(here.g-here.r,0.,1.);
    dark+=lit.r*.10*vec3(1.,.98,.95);
    float grain=noise(sheet*.62)*.55+noise(sheet*1.9)*.45;
    vec3 snow=vec3(.86,.872,.88)*(.95+.07*fibre)-vec3(.05,.045,.04)*smoothstep(.45,.9,fbm(sheet*.004));
    float fall=smoothstep(.52,.62,here.r*1.05+grain*.42-.32)*step(.02,here.r);
    float dust=smoothstep(.62,.95,here.g*.62+grain*.42)*.55*step(.05,here.g);
    float loose=smoothstep(.80,.97,noise(sheet*.55+40.))*smoothstep(.42,.8,fbm(sheet*.007))*.75+smoothstep(.55,.95,fbm(vec2(sheet.x*.004,sheet.y*.01)))*.10*tooth;
    vec3 light=mix(snow,vec3(.075,.07,.072)*(1.+.7*tooth),clamp(max(fall,max(dust,loose)),0.,1.));
    vec3 tone=mix(dark,light,ash);
    float nx=(uv.x-.5)*2.*curve;float bend=sqrt(max(0.,1.-nx*nx));
    float lamp=mix(1.,.34+.66*bend*(.82+.18*smoothstep(-1.,.6,-nx)),step(.001,curve));
    tone*=lamp;
    tone*=1.-.16*pow(abs(uv.y-.5)*2.,3.);
    vec2 q=vec2(p.x,size.y-p.y);vec2 far=tip+vec2(size.x*.5,-size.y*.13);vec2 bendy=tip+vec2(26.,-15.);
    vec2 shade=vec2(-13.,17.);
    float veil=min(arm(q-shade,bendy,far,2.2,5.),arm(q-shade*.35,tip,bendy,.6,2.2));
    tone*=mix(.42,1.,smoothstep(-2.,9.,veil));
    float body=min(arm(q,bendy,far,2.2,5.5),arm(q,tip,bendy,.7,2.2));
    float rim=smoothstep(1.6,-.2,body)-smoothstep(-.4,-2.2,arm(q-vec2(-.6,1.6),bendy,far,2.2,5.5));
    tone=mix(tone,mix(vec3(.10,.098,.095),vec3(.62,.61,.58),clamp(rim,0.,1.)),smoothstep(.9,-.6,body));
    tone+=(hash(p+7.)-.5)*.018;
    color=vec4(pow(clamp(tone,0.,1.),vec3(.96)),1);
  }`,
);

const strokes = [];
let dice = 1;
const random = () => {
  dice = (dice * 16807) % 2147483647;
  return dice / 2147483647;
};
const stroke = (x0, y0, x1, y1, w0, w1 = w0, press = 1) => strokes.push(x0, y0, x1, y1, w0, w1, press, random());

const P = Object.fromEntries(FIGURES.points.map((name, index) => [name, index]));
const at = (clip, sec) => {
  const { fps, frames } = FIGURES.clips[clip];
  const place = Math.max(0, Math.min(frames.length - 1.001, sec * fps));
  const low = Math.floor(place);
  const mix = place - low;
  return frames[low].map((value, index) => value + (frames[low + 1][index] - value) * mix);
};

const LIMBS = [
  ["LeftUpLeg", "LeftLeg", 0.074, 0.05], ["LeftLeg", "LeftFoot", 0.05, 0.032], ["LeftFoot", "LeftToeBaseEnd", 0.03, 0.018],
  ["RightUpLeg", "RightLeg", 0.074, 0.05], ["RightLeg", "RightFoot", 0.05, 0.032], ["RightFoot", "RightToeBaseEnd", 0.03, 0.018],
  ["LeftArm", "LeftForeArm", 0.045, 0.034], ["LeftForeArm", "LeftHand", 0.032, 0.022], ["LeftHand", "LeftHandIndex1End", 0.022, 0.012],
  ["RightArm", "RightForeArm", 0.045, 0.034], ["RightForeArm", "RightHand", 0.032, 0.022], ["RightHand", "RightHandIndex1End", 0.022, 0.012],
  ["Hips", "Spine1", 0.1, 0.12], ["Spine1", "Neck1", 0.12, 0.05],
];

const figure = (frame, { x, y, scale, press = 1, weight = 1, style = "stripe", flip = 1, view = 0 }) => {
  const c = Math.cos(view);
  const s = Math.sin(view);
  const place = (name) => {
    const index = P[name] * 3;
    const px = frame[index] * c + frame[index + 2] * s;
    const pz = -frame[index] * s + frame[index + 2] * c;
    return [x + flip * px * scale, y - frame[index + 1] * scale, pz];
  };
  const near = (first, second) => (place(first)[2] + place(second)[2]) / 2;
  const middle = place("Hips")[2];
  for (const [first, second, r0, r1] of LIMBS) {
    const a = place(first);
    const b = place(second);
    const depth = Math.max(-1, Math.min(1, (near(first, second) - middle) * 5));
    const force = press * (0.82 + 0.18 * depth);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    if (style === "stripe" || style === "both") stroke(a[0], a[1], b[0], b[1], weight * (1.1 + r0 * 16), weight * (0.9 + r1 * 16), force);
    if (style === "outline" || style === "both") {
      const g = style === "both" ? 1.35 : 1;
      stroke(a[0] + nx * r0 * g * scale, a[1] + ny * r0 * g * scale, b[0] + nx * r1 * g * scale, b[1] + ny * r1 * g * scale, weight * 0.8, weight * 0.7, force * 0.72);
      stroke(a[0] - nx * r0 * g * scale, a[1] - ny * r0 * g * scale, b[0] - nx * r1 * g * scale, b[1] - ny * r1 * g * scale, weight * 0.8, weight * 0.7, force * 0.72);
    }
  }
  const mid = (first, second) => {
    const a = place(first);
    const b = place(second);
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const pelvis = mid("LeftUpLeg", "RightUpLeg");
  const chest = mid("LeftArm", "RightArm");
  const hips = place("Hips");
  if (style !== "engrave") {
    stroke(hips[0], hips[1], pelvis[0], pelvis[1], weight * 2.4, weight * 2, press);
    stroke(...place("LeftUpLeg").slice(0, 2), ...place("RightUpLeg").slice(0, 2), weight * 1.5, weight * 1.5, press);
    stroke(...place("LeftArm").slice(0, 2), ...place("RightArm").slice(0, 2), weight * 1.5, weight * 1.5, press);
    stroke(chest[0], chest[1], ...place("Neck1").slice(0, 2), weight * 1.6, weight * 1.3, press);
  }
  for (const name of ["LeftLeg", "RightLeg", "LeftFoot", "RightFoot", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand", "LeftUpLeg", "RightUpLeg", "LeftArm", "RightArm"]) {
    const [px, py] = place(name);
    stroke(px - 0.4, py, px + 0.4, py, weight * 3.1, weight * 3.1, press);
  }
  const neck = place("Neck1");
  const head = place("HeadEnd");
  const crown = [neck[0] + (head[0] - neck[0]) * 1.02, neck[1] + (head[1] - neck[1]) * 1.02];
  stroke(neck[0], neck[1], crown[0], crown[1], weight * 1.6, weight * 1.4, press);
  stroke(crown[0] - 0.4, crown[1], crown[0] + 0.4, crown[1], weight * 5.2, weight * 5.2, press);
};

const inside = (frame, { x, y, scale, flip = 1, view = 0 }) => {
  const c = Math.cos(view);
  const s = Math.sin(view);
  const place = (name) => {
    const index = P[name] * 3;
    return [x + flip * (frame[index] * c + frame[index + 2] * s) * scale, y - frame[index + 1] * scale, -frame[index] * s + frame[index + 2] * c];
  };
  const parts = LIMBS.map(([first, second, r0, r1]) => ({ a: place(first), b: place(second), r0: r0 * scale, r1: r1 * scale }));
  parts.push({ a: place("Neck1"), b: place("HeadEnd"), r0: 0.075 * scale, r1: 0.095 * scale });
  return (px, py) => {
    let best = 0;
    let depth = -99;
    for (const { a, b, r0, r1 } of parts) {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const r = r0 + (r1 - r0) * t;
      const distance = Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t);
      if (distance > r) continue;
      const round = Math.sqrt(1 - (distance / r) ** 2);
      const z = a[2] + (b[2] - a[2]) * t + (round * r) / scale;
      if (z < depth) continue;
      depth = z;
      const side = ((py - a[1] - dy * t) * -1 + (px - a[0] - dx * t) * -0.6) / r;
      best = Math.max(0.12, Math.min(1, 0.42 + 0.5 * side + 0.2 * round));
    }
    return best;
  };
};

const engrave = (frame, options) => {
  const { x, y, scale } = options;
  const shade = inside(frame, options);
  const pitch = options.pitch ?? Math.max(3.2, scale * 0.0125);
  const cell = 4;
  const reach = scale * 1.25;
  for (let line = y - scale * 2; line < y + scale * 0.2; line += pitch) {
    let before = null;
    for (let px = x - reach; px <= x + reach + scale; px += cell) {
      const value = shade(px, line);
      if (value <= 0) {
        before = null;
        continue;
      }
      const next = [px, line + Math.sin(px * 0.05 + line) * 0.35, 0.3 + value * (pitch * 0.38)];
      if (before !== null) stroke(before[0], before[1], next[0], next[1], before[2], next[2], options.press ?? 1);
      before = next;
    }
  }
};

const ruled = (ys, { from = 0, to = W, marks = 0, phase = 0 } = {}) => {
  for (const y of ys) {
    let before = null;
    const seed = random() * 100;
    for (let x = from; x <= to; x += 6) {
      const tremor = (Math.sin(x * 0.21 + seed) + Math.sin(x * 0.083 + seed * 3) + Math.sin(x * 0.37 + seed * 7)) * 0.35;
      const place = marks > 0 ? (((x + phase) % marks) + marks) % marks : 99;
      const tick = place < 9 ? -7 : 0;
      const next = [x, y + tremor + tick];
      if (before !== null) stroke(before[0], before[1], next[0], next[1], 0.62, 0.62, 0.86);
      before = next;
    }
  }
};

const trace = (points, width = 1.5, press = 0.95) => {
  for (let index = 1; index < points.length; index++) stroke(...points[index - 1], ...points[index], width, width, press);
};

const LETTERS = {
  D: [[[0.1, 0], [0.08, 1]], [[0, 0.02], [0.45, 0.08], [0.62, 0.42], [0.5, 0.82], [0, 1]]],
  i: [[[0.08, 0.42], [0.06, 1], [0.16, 0.94]], [[0.1, 0.2], [0.11, 0.23]]],
  d: [[[0.42, 0.5], [0.2, 0.42], [0.02, 0.68], [0.12, 0.98], [0.34, 0.9], [0.45, 0.5]], [[0.5, 0], [0.44, 0.9], [0.56, 0.97]]],
  y: [[[0, 0.42], [0.06, 0.8], [0.22, 0.92], [0.4, 0.72], [0.46, 0.42]], [[0.46, 0.42], [0.36, 1.2], [0.14, 1.36], [0.04, 1.2]]],
  o: [[[0.26, 0.42], [0.04, 0.58], [0.06, 0.9], [0.28, 0.98], [0.44, 0.74], [0.36, 0.46], [0.22, 0.44]]],
  u: [[[0.02, 0.42], [0.02, 0.8], [0.16, 0.98], [0.36, 0.84], [0.42, 0.42]], [[0.42, 0.42], [0.42, 0.88], [0.52, 0.96]]],
  f: [[[0.4, 0.08], [0.26, 0], [0.16, 0.2], [0.12, 1]], [[0, 0.44], [0.36, 0.4]]],
  e: [[[0.04, 0.7], [0.36, 0.62], [0.32, 0.44], [0.14, 0.44], [0.02, 0.72], [0.14, 0.97], [0.38, 0.9]]],
  l: [[[0.1, 0], [0.06, 0.9], [0.18, 0.96]]],
};
const write = (text, x, y, size, press = 0.95) => {
  let pen = x;
  for (const letter of text) {
    if (letter === " ") {
      pen += size * 0.42;
      continue;
    }
    const lift = (random() - 0.5) * size * 0.05;
    let wide = 0;
    for (const line of LETTERS[letter]) {
      for (let index = 1; index < line.length; index++) {
        const [a, b] = [line[index - 1], line[index]];
        stroke(pen + a[0] * size, y + a[1] * size + lift, pen + b[0] * size, y + b[1] * size + lift, 2.1, 1.7, press);
      }
      wide = Math.max(wide, ...line.map((point) => point[0]));
    }
    pen += (wide + 0.13) * size;
  }
  return pen;
};

const wave = (sec) => WAVE.values[Math.max(0, Math.min(WAVE.values.length - 1, Math.round((sec - WAVE.from) * WAVE.rate)))] ?? 0;

const BAR = (240 / 174) * 372;
const linesAround = (y, gap) => {
  const out = [];
  for (let place = y - gap; place > -20; place -= gap) out.push(place);
  for (let place = y + gap; place < H + 20; place += gap) out.push(place);
  return out;
};
const SCENES = {
  walk() {
    const speed = 372;
    const now = Number(query.get("t") ?? TIMES.from + 5.4);
    const needle = W * Number(query.get("needle") ?? 0.7);
    const scale = Number(query.get("scale") ?? 330);
    const gap = Number(query.get("gap") ?? scale * 0.62);
    const y = H * Number(query.get("ground") ?? 0.84);
    const start = now - (needle + 260) / speed;
    ruled(linesAround(y, gap), { marks: BAR, phase: (now - TIMES.from) * speed });
    const points = [];
    for (let sec = start; sec <= now; sec += 0.0042) points.push([needle - (now - sec) * speed, y + wave(sec) * 40]);
    trace(points, 1.7, 1);
    const poses = TIMES.hits.filter((hit) => hit.sec > start && hit.sec <= now);
    poses.forEach((hit, index) => {
      const last = index === poses.length - 1;
      const age = (now - hit.sec) / (now - start);
      const strong = hit.kind === "main";
      const frame = at("walk", 0.2 + ((hit.sec - TIMES.from) % 2.3));
      const px = needle - (now - hit.sec) * speed;
      const place = { x: px, y: y - 4, scale, view: sideView("walk") };
      if (last) marey(frame, { ...place, press: 1, weight: 1.9 });
      else marey(frame, { ...place, press: strong ? 1 - 0.3 * age : 0.62 - 0.2 * age, weight: strong ? 1.2 : 0.5 });
    });
    return { x: needle, y };
  },
  fuse() {
    const speed = 372;
    const needle = W * Number(query.get("needle") ?? 0.84);
    const y = H * Number(query.get("ground") ?? 0.84);
    const scale = Number(query.get("scale") ?? 330);
    const total = needle / speed + 0.3;
    const hits = [];
    let sec = 0;
    let gap = 0.42;
    while (sec < total) {
      hits.push(sec);
      sec += gap;
      gap = Math.max(1 / 31, gap * 0.885);
    }
    ruled(linesAround(y, scale * 0.62), { marks: BAR, phase: 90 });
    const points = [];
    for (let time = 0; time <= total; time += 0.0035) {
      const since = Math.min(...hits.filter((hit) => hit <= time).map((hit) => time - hit));
      points.push([needle - (total - time) * speed, y + Math.sin(since * 170) * Math.exp(-since * 26) * 30]);
    }
    trace(points, 1.7, 1);
    hits.forEach((hit, index) => {
      const frame = at("uneven", 0.3 + hit * 0.95);
      const place = { x: needle - (total - hit) * speed, y: y - 4, scale, view: sideView("uneven") };
      if (index === hits.length - 1) marey(frame, { ...place, press: 1, weight: 1.9 });
      else marey(frame, { ...place, press: 0.95, weight: Math.max(0.42, 1.25 - index * 0.026) });
    });
    return { x: needle, y };
  },
  sleep() {
    const scale = W * Number(query.get("size") ?? 0.3);
    const y = H * Number(query.get("ground") ?? 0.7);
    const frame = at(query.get("clip") ?? "lie", Number(query.get("t") ?? 0.4));
    const view = Number(query.get("view") ?? 0);
    const xs = FIGURES.points.map((_, index) => frame[index * 3] * Math.cos(view) + frame[index * 3 + 2] * Math.sin(view));
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    ruled(linesAround(y, H * 0.17), { marks: BAR, phase: 200 });
    engrave(frame, { x: W * 0.5 - middle * scale, y: y - 6, scale, view, pitch: 6.4 });
    const points = [];
    const needle = W * 0.8;
    for (let x = 0; x <= needle; x += 2) {
      const beat = (x / 372) % 1.38;
      points.push([x, y + Math.sin(beat * 120) * Math.exp(-beat * 16) * 16]);
    }
    trace(points, 1.7, 1);
    return { x: needle, y };
  },
  text() {
    const y = H * 0.4;
    const size = W * Number(query.get("size") ?? 0.075);
    ruled(linesAround(y + size * 0.72, H * 0.17), { marks: BAR, phase: 200 });
    const end = write("Did you feel", W * 0.1, y, size);
    const needle = W * 0.86;
    const points = [];
    for (let x = end + size * 0.3; x < needle; x += 2) {
      const u = (x - end - size * 0.3) / 372;
      points.push([x, y + size * 0.72 + Math.sin(u * Math.PI * 2 * 5.8) * Math.exp(-u * 4) * size * 0.42]);
    }
    trace(points, 1.7, 1);
    return { x: needle, y: y + size * 0.72 };
  },
};
const tip = { ...SCENES, ...EXTRA }[scene]();


const buffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
const lines = gl.createVertexArray();
gl.bindVertexArray(lines);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
const data = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, data);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strokes), gl.STATIC_DRAW);
for (const [index, offset] of [[1, 0], [2, 16]]) {
  gl.enableVertexAttribArray(index);
  gl.vertexAttribPointer(index, 4, gl.FLOAT, false, 32, offset);
  gl.vertexAttribDivisor(index, 1);
}
const plain = gl.createVertexArray();
gl.bindVertexArray(plain);
gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

const texture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texture);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
for (const [name, value] of [["MIN_FILTER", "LINEAR"], ["MAG_FILTER", "LINEAR"], ["WRAP_S", "CLAMP_TO_EDGE"], ["WRAP_T", "CLAMP_TO_EDGE"]]) {
  gl.texParameteri(gl.TEXTURE_2D, gl["TEXTURE_" + name], gl[value]);
}
gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
gl.viewport(0, 0, W, H);
gl.clearColor(0, 0, 0, 1);
gl.clear(gl.COLOR_BUFFER_BIT);
gl.enable(gl.BLEND);
gl.blendEquation(gl.MAX);
gl.useProgram(strokeProgram);
gl.uniform2f(gl.getUniformLocation(strokeProgram, "size"), W, H);
gl.bindVertexArray(lines);
gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, strokes.length / 8);
gl.bindFramebuffer(gl.FRAMEBUFFER, null);
gl.disable(gl.BLEND);
gl.useProgram(sheetProgram);
gl.uniform2f(gl.getUniformLocation(sheetProgram, "size"), W, H);
gl.uniform1f(gl.getUniformLocation(sheetProgram, "ash"), ash);
gl.uniform1f(gl.getUniformLocation(sheetProgram, "scroll"), Number(query.get("scroll") ?? 800));
gl.uniform1f(gl.getUniformLocation(sheetProgram, "curve"), Number(query.get("curve") ?? 0));
gl.uniform2f(gl.getUniformLocation(sheetProgram, "tip"), tip.x, tip.y);
gl.uniform1f(gl.getUniformLocation(sheetProgram, "top"), Number(query.get("top") ?? -400));
gl.uniform1f(gl.getUniformLocation(sheetProgram, "side"), Number(query.get("side") ?? -400));
gl.uniform1f(gl.getUniformLocation(sheetProgram, "bottom"), Number(query.get("bottom") ?? H + 400));
gl.bindVertexArray(plain);
gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
document.title = "drawn " + strokes.length / 8;
