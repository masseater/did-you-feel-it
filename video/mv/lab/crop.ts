import { spawnSync } from "node:child_process";
const [from, to, box, scale = "1"] = process.argv.slice(2);
const [w, h, x, y] = box!.split(",");
const out = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", from!, "-vf", `crop=${w}:${h}:${x}:${y},scale=iw*${scale}:ih*${scale}:flags=neighbor`, to!]);
if (out.status) console.log(out.stderr.toString());
