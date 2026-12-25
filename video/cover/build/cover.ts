import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CLIPS, coded, flags, launch, pack, SCORE } from "../../trailer/build/rig.ts";

const { text, number } = flags(process.argv.slice(2));
const here = resolve(import.meta.dirname, "..");
const out = resolve(text("out", here + "/dist"));
const size = number("size", 3000);

const browser = await launch();
const page = await browser.newPage();
page.on("pageerror", (error) => console.log("ERROR", error.message));
await page.setContent("<body></body>");
await page.evaluate(([score, clips]) => Object.assign(window, { score, clips }), [coded(SCORE), coded(CLIPS)] as const);
await page.addScriptTag({ content: await pack(here + "/src/cover.ts") });
mkdirSync(out, { recursive: true });
for (const [name, kind, quality] of [["cover.png", "image/png", undefined], ["cover.jpg", "image/jpeg", 0.95]] as const) {
  const data = await page.evaluate(([size, kind, quality]) => (window as unknown as { cover: (...args: unknown[]) => Promise<string> }).cover(size, kind, quality), [size, kind, quality] as const);
  const bytes = Buffer.from(data, "base64");
  writeFileSync(out + "/" + name, bytes);
  console.log(out + "/" + name, size + "x" + size, (bytes.length / 1e6).toFixed(1) + " MB");
}
await browser.close();
