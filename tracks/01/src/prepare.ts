import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { writeRaw } from "../../../common/src/index.ts";
import { CLIPS, prepareEarth, REQUESTS, tracePath } from "./earth.ts";
import { fetchAll } from "./fetch.ts";
import { prepareMotions } from "./motion.ts";
import { BANK } from "./reed.ts";
import { fetchTrace } from "./seismic.ts";

await fetchAll();
for (const request of REQUESTS) {
  const trace = await fetchTrace(request, tracePath(request));
  console.log([request.net, request.sta, request.cha, request.from.slice(0, 10)].join(" ") + " " + String(trace.samples.length) + " 点、欠け " + String(trace.gaps));
}
for (const [name, clip] of Object.entries(CLIPS)) {
  const { key, audio } = await prepareEarth(clip, name);
  const path = join(BANK, key + ".f32");
  mkdirSync(dirname(path), { recursive: true });
  writeRaw(path, audio);
}
await prepareMotions();
