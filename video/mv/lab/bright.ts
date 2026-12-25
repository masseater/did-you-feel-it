import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const [folder, width = "328", least = "170", from = "0", to = "9999"] = process.argv.slice(2) as [string, string?, string?, string?, string?];
const SHARE = 0.005;
const stills = readdirSync(folder)
  .flatMap((name) => {
    const found = /-([\d.]+)\.(?:jpg|png)$/.exec(name);
    return found ? [{ name, sec: Number(found[1]) }] : [];
  })
  .filter((still) => still.sec >= Number(from) && still.sec <= Number(to))
  .toSorted((a, b) => a.sec - b.sec);
const reach = (tally: Float64Array, total: number, down: boolean) => {
  let sum = 0;
  for (let step = 0; step < 256; step++) {
    const level = down ? 255 - step : step;
    sum += tally[level]!;
    if (sum >= total * SHARE) return level;
  }
  return 0;
};
const rows = stills.map(({ name, sec }) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-i", folder + "/" + name, "-vf", "scale=" + width + ":-1:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 2 ** 27 });
  const tally = new Float64Array(256);
  for (const value of run.stdout) tally[value]!++;
  const total = run.stdout.length;
  const mean = tally.reduce((sum, count, level) => sum + count * level, 0) / total;
  return { sec, mean, light: reach(tally, total, true), dark: reach(tally, total, false) };
});
const weak = rows.filter((row) => row.light < Number(least));
for (const row of rows) console.log(row.sec.toFixed(2).padStart(7), "bar", (row.sec / (240 / 174)).toFixed(1).padStart(5), "mean", row.mean.toFixed(0).padStart(3), "light", String(row.light).padStart(3), "dark", String(row.dark).padStart(3), weak.includes(row) ? "WEAK" : "");
console.log(weak.length + " of " + rows.length + " under " + least);
