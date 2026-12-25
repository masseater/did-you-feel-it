import { mkdirSync, writeFileSync } from "node:fs";
import { flags, launch } from "../build/rig.ts";

const given = flags(process.argv.slice(2));
const out = given.text("out", "out/stills");
const shape = given.text("shape", "wide");
const workers = given.number("workers", 3);
const shrink = given.number("shrink", 1);
const kind = given.text("kind", "jpg");
const address = "http://127.0.0.1:5299" + given.text("page", "/trailer/lab/film.html");
const columns = given.number("sheet", 0);
const cell = given.number("cell", 0);
const keep = given.on("keep") || !columns;
const shares = given.text("shots", "").split(",").filter(Boolean).map(Number);
const [since, until] = [given.number("since", 0), given.number("until", 1e9)];
const [w, h] = shape === "wide" ? [1920, 1080] : shape === "tall" ? [1080, 1920] : (shape.split("x").map(Number) as [number, number]);
const seconds = given.rest.flatMap((arg) => {
  const range = /^([\d.]+)-([\d.]+)\/([\d.]+)$/.exec(arg);
  if (!range) return [Number(arg)];
  const [from, to, step] = range.slice(1).map(Number) as [number, number, number];
  return Array.from({ length: Math.floor((to - from) / step + 1e-6) + 1 }, (_, index) => from + index * step);
});
mkdirSync(out, { recursive: true });
const browser = await launch();
if (shares.length) {
  const page = await browser.newPage();
  await page.goto(address);
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60000 });
  const times = await page.evaluate(() => {
    const { film } = window as unknown as { film: { camera: { cutTimes: number[] }; closing: { dark: number } } };
    return [0.12, ...film.camera.cutTimes, film.closing.dark];
  });
  times.slice(0, -1).forEach((sec, index) => {
    for (const share of shares) {
      const at = sec + (times[index + 1]! - sec) * share;
      if (at >= since && at < until) seconds.push(at);
    }
  });
  await page.close();
}
const queue = seconds.map((sec, index) => ({ sec, index }));
const shots: Array<{ sec: number; url: string }> = [];
await Promise.all(
  Array.from({ length: Math.min(workers, queue.length) }, async () => {
    const page = await browser.newPage({ viewport: { width: 200, height: 200 } });
    page.on("console", (message) => message.type() === "error" && console.log(message.text()));
    page.on("pageerror", (error) => console.log("ERROR", error.message));
    await page.goto(address);
    await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60000 });
    for (let job = queue.shift(); job; job = queue.shift()) {
      const start = Date.now();
      const url = await page.evaluate(([sec, w, h, kind, shrink]) => (window as unknown as { frame: (...args: unknown[]) => string }).frame(sec, w, h, kind, 0.92, shrink), [job.sec, w, h, kind === "png" ? "image/png" : "image/jpeg", shrink] as const);
      shots[job.index] = { sec: job.sec, url };
      const name = out + "/" + shape + "-" + job.sec.toFixed(3).padStart(7, "0") + "." + kind;
      if (keep) writeFileSync(name, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      if (queue.length % 10 === 0) console.log(name, Date.now() - start, "ms");
    }
    await page.close();
  }),
);
if (columns) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  const wide = cell || Math.floor(2000 / columns) - 4;
  const text = (sec: number) => Math.floor(sec / 60) + ":" + (sec % 60).toFixed(2).padStart(5, "0");
  const figures = shots.map(({ sec, url }) => "<figure><img src='" + url + "'><figcaption>" + text(sec) + "</figcaption></figure>").join("");
  const style = "body{margin:0;background:#4a2a12;font:12px/16px sans-serif;color:#fff}main{display:grid;grid-template-columns:repeat(" + columns + "," + wide + "px);gap:4px;padding:4px;width:max-content}figure{margin:0}img{display:block;width:" + wide + "px;height:auto}figcaption{height:16px;padding-left:2px}";
  await page.setContent("<style>" + style + "</style><main>" + figures + "</main>");
  const name = out + "/sheet-" + shape + ".jpg";
  writeFileSync(name, await page.locator("main").screenshot({ type: "jpeg", quality: 90 }));
  console.log(name, shots.length);
}
await browser.close();
