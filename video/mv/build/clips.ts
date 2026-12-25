import { cut, writePack } from "../stage/mocap/clips.ts";
import { orders } from "./orders.ts";

const [raw, out] = process.argv.slice(2);

const clips = orders.map((order) => cut(raw!, order));
for (const clip of clips) console.log(clip.name.padEnd(10), clip.loop ? "loop" : "shot", String(clip.count).padStart(4), (clip.seconds.toFixed(2) + "s").padStart(7), "stride", clip.stride.toFixed(2), "cost", clip.cost.toFixed(4), "floor", clip.floor.toFixed(3));
writePack(out!, clips);
