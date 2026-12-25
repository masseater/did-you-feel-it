import { spawnSync } from "node:child_process";

const [out, columns, width, ...files] = process.argv.slice(2) as [string, string, string, ...string[]];
const count = Number(columns);
const w = Number(width);
const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", files[0]!]);
const [wide, tall] = probe.stdout.toString().trim().split(",").map(Number) as [number, number];
const h = Math.round(((tall / wide) * w) / 2) * 2;
const scaled = files.map((_, index) => `[${index}:v]scale=${w}:${h}:flags=lanczos,setsar=1[v${index}]`).join(";");
const names = files.map((_, index) => `[v${index}]`).join("");
const layout = files.map((_, index) => `${(index % count) * (w + 8)}_${Math.floor(index / count) * (h + 8)}`).join("|");
const graph = files.length === 1 ? scaled.replace("[v0]", "[out]") : `${scaled};${names}xstack=inputs=${files.length}:layout=${layout}:fill=0x553311[out]`;
const run = spawnSync("ffmpeg", ["-v", "error", "-y", ...files.flatMap((file) => ["-i", file]), "-filter_complex", graph, "-map", "[out]", "-frames:v", "1", "-q:v", "2", out]);
console.log(run.stderr.toString() || out);
