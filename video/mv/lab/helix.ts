import { Cast } from "../stage/src/cast.ts";
import { nod, readMoves, strike } from "../stage/src/pose.ts";
import { engraved } from "../stage/src/figure.ts";
import { Stage } from "../stage/src/stage.ts";
import { Trace } from "../stage/src/trace.ts";
import type { View } from "../stage/src/view.ts";

const query = new URLSearchParams(location.search);
const num = (name: string, fallback: number) => Number(query.get(name) ?? fallback);
const W = num("w", 1920);
const H = num("h", 1080);
const canvas = document.getElementById("c") as HTMLCanvasElement;
canvas.width = W;
canvas.height = H;
const moves = readMoves(await (await fetch("/stage/clips.bin")).arrayBuffer());
const stage = new Stage(canvas);
const { gl } = stage;
const mesh = engraved(num("inner", 5));
const now = num("t", 20);
const zoom = num("zoom", 0.42);
const size = 330;
const bar = 1.37931;
const cycle = 1.0345;
const factor = num("factor", 1.6);
const speed = (moves.clips[0]!.stride / cycle) * size * factor;
const turnBars = num("bars", 8);
const around = turnBars * bar * speed;
const radius = around / (Math.PI * 2);
const pitch = num("pitch", 640);
const slope = pitch / around;
const cast = new Cast();
const ground = new Trace();
const hits: Array<{ sec: number; force: number }> = [];
for (let index = -num("before", 0); index < 20; index++) for (const [step, force] of [[0, 1], [3, 0.5], [6, 0.5], [9, 0.8], [12, 0.5], [14, 0.5]] as const) hits.push({ sec: index * bar + step * 0.086207, force });
const shake = (sec: number) => {
  let sum = 0;
  const near = Math.floor(sec / bar) * 6;
  for (let index = Math.max(0, near - 6); index < Math.min(hits.length, near + 8 + num("before", 0) * 6); index++) {
    const hit = hits[index]!;
    const since = sec - hit.sec;
    if (since >= 0 && since < 0.5) sum += Math.sin(since * 2 * Math.PI * 58) * Math.exp(-since * 17) * hit.force * 26;
  }
  return sum;
};
for (let sec = -40; sec <= now; sec += 1 / 480) ground.add(sec * speed, -slope * sec * speed, shake(sec), sec);
const subs = num("subs", 5);
hits.forEach((hit) => {
  for (let sub = 0; sub < subs; sub++) {
    const sec = hit.sec + sub * 0.0165;
    const x = sec * speed - 0.4 * size;
    cast.expose({
      pose: nod(strike(moves, "walk", sec / cycle + 0.1), 0.2),
      x,
      y: -slope * x,
      size,
      birth: sec,
      until: sec + 0.02,
      bold: sub === 0 ? 2.6 : 1.4 * Math.pow(0.7, sub),
      thin: sub === 0 ? 1.9 * (0.6 + hit.force * 0.5) : 1.2 * Math.pow(0.7, sub) + 0.4,
      fade: 0.35,
      body: sub === 0 ? 0.8 : 0,
    });
  }
});
const poses = cast.table(gl);
const points = ground.table(gl);
const tip: [number, number] = [W * num("tx", 0.66), H * num("ty", 0.2)];
const at = now * speed;
const view: View = { tip, at: [at, -slope * at], zoom, drum: radius, turn: num("turn", 0.75), lean: num("lean", 0.12), reach: radius * num("reach", 5) };
const light: [number, number, number] = [-0.6, 0.4, 0.5];
const thick = num("thick", Math.pow(zoom, -0.45));
stage.begin();
const shared = { view, size: stage.size, now, grain: stage.grain.texture };
const which = Array.from({ length: cast.count }, (_, index) => index).filter((index) => cast.births[index]! <= now);
which.sort((a, b) => Math.floor(a / subs) - Math.floor(b / subs) || (b % subs) - (a % subs));
stage.trace.draw({ ...shared, points, first: 0, last: ground.upTo(now), step: 2, line: { width: 1.7 * thick, swing: 1, press: 0.3, shade: 1 }, soft: 40, liveSince: -99 });
stage.cast.draw({ ...shared, poses, mesh, which, ink: { width: thick, veil: 0.85, press: 0.45 }, light });
stage.finish(view, {
  bottom: -slope * at - num("below", 700),
  top: -slope * at + num("above", 2600),
  soft: 26,
  ash: num("ash", 0),
  needle: { angle: num("angle", 0.1), scale: Math.pow(zoom, 0.6), lift: 0, show: 1 },
  lamp: [num("amb", 0.22), num("lampx", -0.45), num("lampz", 0.9), num("room", 0.012)],
});
console.info("radius", radius, "around", around);
(window as unknown as { done: boolean }).done = true;
