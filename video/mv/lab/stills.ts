import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");
const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => {
  const index = args.indexOf("--" + name);
  return index < 0 ? fallback : args.splice(index, 2)[1]!;
};
const out = flag("out", "stills");
const shape = flag("shape", "wide");
const workers = Number(flag("workers", "3"));
const shrink = Number(flag("shrink", "1"));
const sheet = Number(flag("sheet", "0"));
const kind = flag("kind", "jpg");
const only = flag("only", "");
const [w, h] = shape === "wide" ? [1920, 1080] : shape === "tall" ? [1080, 1920] : (shape.split("x").map(Number) as [number, number]);
const BAR = 240 / 174;
const seconds = args.flatMap((arg) => {
  const range = /^b([\d.]+)-([\d.]+)\/([\d.]+)$/.exec(arg);
  if (range) {
    const [from, to, step] = range.slice(1).map(Number) as [number, number, number];
    return Array.from({ length: Math.floor((to - from) / step + 1e-6) + 1 }, (_, index) => (from + index * step) * BAR);
  }
  const bar = /^b([\d.]+)(?::([\d.]+))?$/.exec(arg);
  if (bar) return [(Number(bar[1]) + Number(bar[2] ?? 0) / 16) * BAR];
  return [Number(arg)];
});
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const queue = seconds.map((sec, index) => ({ sec, index }));
const names: string[] = [];
await Promise.all(
  Array.from({ length: Math.min(workers, queue.length) }, async () => {
    const page = await browser.newPage({ viewport: { width: 200, height: 200 } });
    page.on("console", (message) => message.type() === "error" && console.log(message.text()));
    page.on("pageerror", (error) => console.log("ERROR", error.message));
    await page.goto((process.env["LAB"] ?? "http://127.0.0.1:5199") + "/lab/film.html" + (only ? "?only=" + only : ""));
    await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60000 });
    for (let job = queue.shift(); job; job = queue.shift()) {
      const start = Date.now();
      const url = await page.evaluate(([sec, w, h, kind, shrink]) => (window as unknown as { frame: (...args: unknown[]) => Promise<string> }).frame(sec, w, h, kind, 0.93, shrink), [job.sec, w, h, kind === "png" ? "image/png" : "image/jpeg", shrink] as const);
      const name = out + "/" + shape + "-" + job.sec.toFixed(3).padStart(7, "0") + "." + kind;
      names[job.index] = name;
      writeFileSync(name, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      if (queue.length % 10 === 0 || seconds.length < 12) console.log(name, (job.sec / BAR).toFixed(2), Date.now() - start, "ms");
    }
    await page.close();
  }),
);
await browser.close();
if (sheet) {
  const list = out + "/list.txt";
  writeFileSync(list, names.map((name) => "file '" + name.slice(out.length + 1) + "'\nduration 1").join("\n"));
  const rows = Math.ceil(names.length / sheet);
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-vf", "tile=" + sheet + "x" + rows + ":padding=6:margin=6:color=0x553311", "-frames:v", "1", "-q:v", "3", out + "/sheet-" + shape + ".jpg"]);
  console.log(run.stderr.toString() || out + "/sheet-" + shape + ".jpg");
}
