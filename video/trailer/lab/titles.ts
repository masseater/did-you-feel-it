import { readFileSync } from "node:fs";
import { project } from "../../mv/stage/src/view.ts";
import { Closing } from "../src/closing.ts";
import { chorusOf, EARLY, titleOf } from "../src/marks.ts";
import { riseOf } from "../src/records.ts";
import { Score } from "../src/score.ts";
import { Path, ROUND } from "../src/sheet.ts";
import { Camera, layoutOf, REACH } from "../src/shots.ts";

const raw = readFileSync(process.argv[2] ?? "data/trailer.bin");
const score = new Score(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
const path = new Path(score, riseOf(score));
const closing = new Closing(score);
const chorus = chorusOf(score);
const camera = new Camera(score, path, closing, chorus);
const boxes = score.rows.map((row, line) => (chorus?.line === line ? { ...chorus.box, begun: chorus.from, title: row.title } : { ...titleOf(line), begun: row.from - EARLY, title: row.title }));
const horizon = Math.acos(1 / REACH);
const RATE = 60;
const CROSS = 0.8;

for (const [w, h] of [[1920, 1080], [1080, 1920]] as const) {
  const layout = layoutOf(w, h);
  const spans: Array<{ from: number; to: number; title: string; least: number; most: number; lap: number }> = [];
  for (let frame = 0; frame / RATE < closing.dark; frame++) {
    const now = frame / RATE;
    const shot = camera.shot(now, layout);
    const view = { tip: shot.tip, at: shot.at, zoom: shot.zoom, drum: shot.drum, turn: shot.turn, lean: shot.lean, reach: shot.drum ? shot.drum * REACH : 1e6 };
    boxes.forEach(({ from, to, begun, title }, line) => {
      if (now < begun) return;
      for (const lap of shot.flat ? [0] : [0, 1]) {
        let faced = 0;
        let seen = 0;
        for (let u = 0; u <= 12; u++) {
          const x = from[0] + ((to[0] - from[0]) * u) / 12 + lap * ROUND;
          if (shot.drum && Math.abs((x - shot.at[0]) / shot.drum + shot.turn) > horizon) continue;
          faced++;
          const [sx, sy] = project(view, x, (from[1] + to[1]) / 2);
          const inside = shot.over ? sx >= 0 && sx <= w && h - sy <= h && h - sy >= 0 : sx >= 0 && sx <= w && sy >= 0 && sy <= h;
          if (inside) seen++;
        }
        const share = faced ? seen / faced : 0;
        if (share === 0 || share === 1) continue;
        const span = spans.find((one) => one.title === title && one.lap === lap && now - one.to < 0.06);
        if (span) Object.assign(span, { to: now, least: Math.min(span.least, share), most: Math.max(span.most, share) });
        else spans.push({ from: now, to: now, title, lap, least: share, most: share });
      }
    });
  }
  const slow = spans.filter((span) => span.to - span.from > CROSS);
  console.log(w + "x" + h, slow.length ? "" : "no title stays cut for more than " + CROSS + " s");
  for (const span of slow) console.log("  " + span.from.toFixed(2) + "-" + span.to.toFixed(2), span.title, span.lap ? "right" : "left", span.least.toFixed(2) + "-" + span.most.toFixed(2));
  if (slow.length) process.exitCode = 1;
}
