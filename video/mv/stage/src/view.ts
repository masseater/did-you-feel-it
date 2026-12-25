import type { GL, Program } from "./gl.ts";

export type View = {
  tip: [number, number];
  at: [number, number];
  zoom: number;
  drum: number;
  turn: number;
  lean: number;
  reach: number;
};

export const flatView = (tip: [number, number], at: [number, number], zoom: number): View => ({ tip, at, zoom, drum: 0, turn: 0, lean: 0, reach: 1e6 });

export const VIEW = `
uniform vec2 uSize;
uniform vec2 uTip;
uniform vec2 uAt;
uniform float uZoom;
uniform vec4 uDrum;
uniform vec2 uAnchor;
vec3 leaned(vec3 q){float c=cos(uDrum.z),s=sin(uDrum.z);return vec3(q.x,q.y*c+q.z*s,q.z*c-q.y*s);}
vec4 place(vec2 p){
  if(uDrum.x<=0.)return vec4(uTip+(p-uAt)*uZoom,1.,1.);
  float a=(p.x-uAt.x)/uDrum.x+uDrum.y;
  vec3 q=leaned(vec3(sin(a)*uDrum.x,p.y-uAt.y,cos(a)*uDrum.x));
  vec3 n=leaned(vec3(sin(a),0.,cos(a)));
  float k=uDrum.w/(uDrum.w-q.z);
  float facing=dot(normalize(vec3(-q.xy,uDrum.w-q.z)),n);
  return vec4(uTip+(q.xy*k-uAnchor)*uZoom,k,facing);
}
`;

export const anchorOf = (view: View): [number, number] => {
  if (view.drum <= 0) return [0, 0];
  const c = Math.cos(view.lean);
  const s = Math.sin(view.lean);
  const x = Math.sin(view.turn) * view.drum;
  const z0 = Math.cos(view.turn) * view.drum;
  const k = view.reach / (view.reach - z0 * c);
  return [x * k, z0 * s * k];
};

export const project = (view: View, x: number, y: number): [number, number, number] => {
  if (view.drum <= 0) return [view.tip[0] + (x - view.at[0]) * view.zoom, view.tip[1] + (y - view.at[1]) * view.zoom, 1];
  const angle = (x - view.at[0]) / view.drum + view.turn;
  const c = Math.cos(view.lean);
  const s = Math.sin(view.lean);
  const qx = Math.sin(angle) * view.drum;
  const qy = y - view.at[1];
  const qz = Math.cos(angle) * view.drum;
  const ly = qy * c + qz * s;
  const lz = qz * c - qy * s;
  const k = view.reach / (view.reach - lz);
  const anchor = anchorOf(view);
  return [view.tip[0] + (qx * k - anchor[0]) * view.zoom, view.tip[1] + (ly * k - anchor[1]) * view.zoom, Math.cos(angle)];
};

export const sendView = (gl: GL, program: Program, view: View, size: [number, number]) => {
  gl.uniform2f(program.spot("uSize"), size[0], size[1]);
  gl.uniform2f(program.spot("uTip"), view.tip[0], view.tip[1]);
  gl.uniform2f(program.spot("uAt"), view.at[0], view.at[1]);
  gl.uniform1f(program.spot("uZoom"), view.zoom);
  gl.uniform4f(program.spot("uDrum"), view.drum, view.turn, view.lean, view.reach);
  const anchor = anchorOf(view);
  gl.uniform2f(program.spot("uAnchor"), anchor[0], anchor[1]);
};
