import { Film, SCENES } from "../src/film.ts";

const held = window as unknown as Record<string, unknown> & { song: string; clips: string };
const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer;
const packed = (data: Uint8Array) => {
  let text = "";
  for (let at = 0; at < data.length; at += 0x8000) text += String.fromCharCode(...data.subarray(at, at + 0x8000));
  return btoa(text);
};

const film = new Film(document.createElement("canvas"), bytes(held.song), bytes(held.clips));
const { gl } = film.stage;
const drawn = { indices: 0, points: 0 };
const elements = gl.drawElementsInstanced.bind(gl);
const arrays = gl.drawArraysInstanced.bind(gl);
gl.drawElementsInstanced = (mode, count, type, offset, times) => {
  drawn.indices += count * times;
  elements(mode, count, type, offset, times);
};
gl.drawArraysInstanced = (mode, first, count, times) => {
  drawn.points += count * times;
  arrays(mode, first, count, times);
};

const LIGHT = Float32Array.from({ length: 256 }, (_, value) => (value <= 10 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
const warmed = new Set<string>();

const take = (time: number, w: number, h: number) => {
  const picture = new Uint8Array(w * h * 4);
  const from = performance.now();
  film.draw(time, w, h);
  const spent = performance.now() - from;
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  return { picture, spent };
};

const print = (picture: Uint8Array) => {
  let [one, two] = [0x811c9dc5, 0x9e3779b9];
  for (const word of new Uint32Array(picture.buffer)) {
    one = Math.imul(one ^ word, 0x01000193);
    two = Math.imul(two + word, 0x85ebca6b) ^ (two >>> 13);
  }
  return (one >>> 0).toString(16).padStart(8, "0") + (two >>> 0).toString(16).padStart(8, "0");
};

const cells = (picture: Uint8Array, w: number, h: number, side: number) => {
  const wide = w / side;
  const sums = new Float32Array(wide * (h / side));
  for (let y = 0, at = 0; y < h; y++)
    for (let x = 0; x < w; x++, at += 4) sums[Math.floor(y / side) * wide + Math.floor(x / side)]! += 0.2126 * LIGHT[picture[at]!]! + 0.7152 * LIGHT[picture[at + 1]!]! + 0.0722 * LIGHT[picture[at + 2]!]!;
  return Uint8Array.from(sums, (sum) => Math.round((sum / side / side) * 255));
};

const changed = (one: Uint8Array, two: Uint8Array) => {
  let count = 0;
  for (let at = 0; at < one.length; at += 4) if (Math.abs(one[at + 1]! - two[at + 1]!) > 20) count++;
  return count;
};

const jumps = (times: number[], w: number, h: number) => {
  let last: Uint8Array | undefined;
  return times.map((time) => {
    const { picture } = take(time, w, h);
    const count = last ? changed(last, picture) : 0;
    last = picture;
    return count;
  });
};

const STEP = 0.004;
const REACH = 9;

const strike = (time: number, w: number, h: number) => {
  const [, still, struck] = jumps([time - 0.003, time - 0.001, time + 0.001], w, h) as [number, number, number];
  if (struck >= Math.max(12, still * 2.5)) return { late: 0, seen: struck, still };
  const steps = jumps(Array.from({ length: REACH * 2 + 2 }, (_, index) => time + (index - REACH - 0.5) * STEP), w, h).slice(1);
  const usual = steps.toSorted((a, b) => a - b)[REACH]!;
  const first = steps.map((count, index) => ({ count, late: (index - REACH) * STEP })).filter(({ count }) => count >= Math.max(12, usual * 2.5));
  const near = first.toSorted((a, b) => Math.abs(a.late) - Math.abs(b.late))[0];
  return { late: near?.late, seen: near?.count ?? struck, still: usual };
};

const failures = () => {
  const code = gl.getError();
  return gl.isContextLost() ? "the WebGL context was lost" : code ? "WebGL error 0x" + code.toString(16) : "";
};

Object.assign(held, {
  scenes: Object.keys(SCENES).map((name, index) => ({ name, from: film.scenes[index]!.from, to: film.scenes[index]!.to })),
  renderer: String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
  warm: (w: number, h: number) => {
    if (!warmed.has(w + "x" + h)) film.warm(w, h);
    warmed.add(w + "x" + h);
  },
  prints: (orders: Array<[number, number, number]>) => orders.map(([time, w, h]) => print(take(time, w, h).picture)),
  apart: (time: number, w: number, h: number, before: Array<[number, number, number]>) => {
    const one = take(time, w, h).picture;
    for (const [other, wide, high] of before) film.draw(other, wide, high);
    const two = take(time, w, h).picture;
    return { count: one.reduce((sum, value, at) => sum + Number(value !== two[at]), 0), most: one.reduce((most, value, at) => Math.max(most, Math.abs(value - two[at]!)), 0) };
  },
  walk: (times: number[], w: number, h: number, side: number) => {
    const grid = new Uint8Array((times.length * w * h) / side / side);
    const rows = times.map((time, index) => {
      drawn.indices = drawn.points = 0;
      const { picture, spent } = take(time, w, h);
      grid.set(cells(picture, w, h, side), (index * w * h) / side / side);
      const words = new Uint32Array(picture.buffer);
      return { time, spent, indices: drawn.indices, points: drawn.points, flat: words.every((word) => word === words[0]) };
    });
    return { grid: packed(grid), rows, failure: failures() };
  },
  strikes: (times: number[], w: number, h: number) => ({ rows: times.map((time) => ({ time, ...strike(time, w, h) })), failure: failures() }),
  still: (time: number, w: number, h: number) => {
    film.draw(time, w, h);
    return film.stage.canvas.toDataURL("image/jpeg", 0.93);
  },
});
