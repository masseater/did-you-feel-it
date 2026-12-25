import { Cast } from "../stage/src/cast.ts";
import { nod, readMoves, strike } from "../stage/src/pose.ts";
import { engraved } from "../stage/src/figure.ts";
import { Stage } from "../stage/src/stage.ts";
import { Trace } from "../stage/src/trace.ts";
import { flatView, type View } from "../stage/src/view.ts";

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
const mesh = engraved(num("inner", 9));
const scene = query.get("scene") ?? "walk";
const now = num("t", 6);
const zoom = num("zoom", 1);
const speed = 445;
const size = num("size", 330);
const cast = new Cast();
const ground = new Trace();
const cycle = 1.0345;
const hits: Array<{ sec: number; force: number }> = [];
if (scene === "walk") for (let bar = 0; bar < 8; bar++) for (const [step, force] of [[0, 1], [3, 0.5], [6, 0.5], [9, 0.8], [12, 0.5], [14, 0.5]] as const) hits.push({ sec: bar * 1.37931 + step * 0.086207, force });
if (scene === "fuse") {
  let sec = 0;
  let gap = 0.42;
  while (sec < now) {
    hits.push({ sec, force: 0.8 });
    sec += gap;
    gap = Math.max(1 / 31, gap * 0.9);
  }
}
const stride = moves.clips[0]!.stride;
const travel = stride / cycle;
const paperSpeed = travel * size;
const shake = (sec: number) => {
  let sum = 0;
  for (const hit of hits) {
    const since = sec - hit.sec;
    if (since >= 0 && since < 0.5) sum += Math.sin(since * 2 * Math.PI * 58) * Math.exp(-since * 17) * hit.force * 26;
  }
  return sum;
};
for (let sec = -6; sec <= now + 0.1; sec += 1 / 960) ground.add(sec * paperSpeed, 0, shake(sec), sec);
const subs = num("subs", 8);
hits.forEach((hit, index) => {
  const next = hits[index + 1]?.sec ?? hit.sec + 0.3;
  const count = scene === "fuse" ? Math.max(1, Math.round(Math.min(subs, (next - hit.sec) * 40))) : subs;
  for (let sub = 0; sub < count; sub++) {
    const sec = hit.sec + sub * num("gap", 0.0165);
    const pose = nod(strike(moves, "walk", sec / cycle + 0.1), num("nod", 0.2));
    const force = hit.force * Math.pow(0.72, sub);
    cast.expose({
      pose,
      x: sec * paperSpeed - num("behind", 0.4) * size,
      y: 0,
      size,
      birth: sec,
      until: sec + 0.02,
      bold: sub === 0 ? 2.6 * (0.6 + hit.force * 0.5) : 1.6 * force,
      thin: sub === 0 ? 1.8 * (0.5 + hit.force * 0.6) : 1.1 * force + 0.5,
      fade: 0.35,
      body: sub === 0 ? num("body", 0.75) : 0,
    });
  }
});
const poses = cast.table(gl);
const points = ground.table(gl);
const rows = new Trace();
const pitch = num("pitch", 360);
for (let row = -3; row < 6; row++) {
  if (row === 0) continue;
  for (let x = -4000; x < now * paperSpeed + 2500; x += 5) {
    const tick = ((x % (paperSpeed * 1.37931)) + paperSpeed * 1.37931) % (paperSpeed * 1.37931);
    rows.add(x, row * pitch + (tick < 10 ? 7 * (1 - Math.abs(tick - 5) / 5) : 0) + Math.sin(x * 0.11 + row) * 0.5 + Math.sin(x * 0.043 + row * 3) * 0.6, 0, -1);
  }
  rows.lift();
}
const old = rows.table(gl);
const tip: [number, number] = [W * num("tx", 0.74), H * num("ty", 0.17)];
const view: View = { ...flatView(tip, [now * paperSpeed, num("dy", 0)], zoom), drum: num("drum", 0), turn: num("turn", 0.3), lean: num("lean", 0), reach: num("reach", 9000) };
const light: [number, number, number] = [num("lx", -0.6), num("ly", 0.4), num("lz", 0.5)];
const ink = { width: 1, veil: num("veil", 0.85), press: num("press", 0.5) };
stage.begin();
const shared = { view, size: stage.size, now, grain: stage.grain.texture };
stage.trace.draw({ ...shared, points: old, first: 0, last: rows.count - 3, line: { width: 1.05, swing: 1, press: 0.72, shade: 0.75 } });
const which = Array.from({ length: cast.count }, (_, index) => index).filter((index) => cast.births[index]! <= now);
if (scene === "walk") which.sort((a, b) => Math.floor(a / subs) - Math.floor(b / subs) || (b % subs) - (a % subs));
stage.cast.draw({ ...shared, poses, mesh, which, ink, light });
stage.trace.draw({ ...shared, points, first: Math.max(0, ground.upTo(now) - 7200), last: ground.upTo(now), line: { width: num("line", 1.8), swing: 1, press: 0.35, shade: 1 }, soft: 40, liveSince: -99 });
stage.finish(view, {
  bottom: num("bottom", -2 * pitch),
  top: num("top", 6 * pitch),
  soft: num("soft", 26),
  ash: num("ash", 0),
  needle: { angle: num("angle", 0.13), scale: Math.pow(zoom, 0.85), lift: num("lift", 0), show: 1 },
});
(window as unknown as { done: boolean }).done = true;
