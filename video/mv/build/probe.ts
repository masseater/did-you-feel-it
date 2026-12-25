import type { Paper } from "../stage/src/paper.ts";
import type { View } from "../stage/src/view.ts";
import { Film, SCENES } from "../src/film.ts";
import { layoutOf } from "../src/frame.ts";

const held = window as unknown as Record<string, unknown> & { song: string; clips: string };
const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer;
const packed = (data: Uint8Array) => {
  let text = "";
  for (let at = 0; at < data.length; at += 0x8000) text += String.fromCharCode(...data.subarray(at, at + 0x8000));
  return btoa(text);
};

const film = new Film(document.createElement("canvas"), bytes(held.song), bytes(held.clips));
const { stage } = film;
const { gl } = stage;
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
  for (let at = 1; at < one.length; at += 4) if (Math.abs(one[at]! - two[at]!) > 20) count++;
  return count;
};

const EDGE = 0.0001;

const bow = (time: number, w: number, h: number) => {
  let bent = 0;
  const idle = { draw: () => {} };
  Object.assign(stage.trace, idle);
  Object.assign(stage.cast, idle);
  Object.assign(stage, { finish: (_: View, { needle }: Paper) => void (bent = ((needle.flex?.[1] ?? 0) * needle.scale * needle.show) / layoutOf(w, h).unit) });
  try {
    film.draw(time, w, h);
  } finally {
    for (const [owner, name] of [[stage.trace, "draw"], [stage.cast, "draw"], [stage, "finish"]] as const) Reflect.deleteProperty(owner, name);
  }
  return Math.round(bent * 1000) / 1000;
};

const strike = (time: number, w: number, h: number) => {
  const [before, rested, after] = [time - EDGE * 7, time - EDGE * 3, time + EDGE].map((one) => take(one, w, h).picture) as [Uint8Array, Uint8Array, Uint8Array];
  return { still: changed(before, rested), seen: changed(rested, after), bends: [time - 0.002, ...Array.from({ length: 33 }, (_, step) => time + step / 240)].map((one) => bow(one, w, h)) };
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
    return stage.canvas.toDataURL("image/jpeg", 0.93);
  },
});
