import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");
const [folder, out, columns, limit = "3000", from = "0", to = "9999"] = process.argv.slice(2) as [string, string, string, string?, string?, string?];
const stills = readdirSync(folder)
  .flatMap((name) => {
    const found = /-([\d.]+)\.(?:jpg|png)$/.exec(name);
    return found ? [{ name, sec: Number(found[1]) }] : [];
  })
  .filter((still) => still.sec >= Number(from) && still.sec <= Number(to))
  .toSorted((a, b) => a.sec - b.sec);
const count = Number(columns);
const rows = Math.ceil(stills.length / count);
const BAR = 240 / 174;
const label = (sec: number) => Math.floor(sec / 60) + ":" + (sec % 60).toFixed(sec % 1 ? 1 : 0).padStart(sec % 1 ? 4 : 2, "0") + "　" + Math.floor(sec / BAR + 1e-6);
const images = stills.map((still) => {
  const bytes = readFileSync(resolve(folder, still.name));
  return `<figure><img src="data:image/${still.name.endsWith("png") ? "png" : "jpeg"};base64,${bytes.toString("base64")}"><figcaption>${label(still.sec)}</figcaption></figure>`;
});
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
await page.setContent(`<style>
body{margin:0;background:#4a2a12;font:11px/15px sans-serif;color:#fff}
main{display:grid;grid-template-columns:repeat(${count},var(--w));gap:4px;padding:4px;width:max-content}
figure{margin:0}img{display:block;width:var(--w);height:auto}figcaption{height:15px;padding-left:2px}
</style><main style="--w:100px">${images.join("")}</main>`);
const ratio = await page.evaluate(() => {
  const image = document.querySelector("img")!;
  return image.naturalHeight / image.naturalWidth;
});
const most = Number(limit);
const w = Math.floor(Math.min((most - 4) / count - 4, ((most - 4) / rows - 19) / ratio));
await page.evaluate((w) => document.querySelector("main")!.style.setProperty("--w", w + "px"), w);
const shot = await page.locator("main").screenshot({ type: "jpeg", quality: 90 });
writeFileSync(out, shot);
await browser.close();
console.log(out, stills.length, "stills", count + "x" + rows, "cell", w);
