import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");
const [out, ...jobs] = process.argv.slice(2);
mkdirSync(out!, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const job of jobs) {
  const [name, ...rest] = job.split("=");
  const query = rest.join("=");
  const found = new URLSearchParams(query);
  const page = await browser.newPage({ viewport: { width: Number(found.get("w") ?? 1920), height: Number(found.get("h") ?? 1080) } });
  page.on("console", (message) => message.type() === "error" && console.log(name, message.text()));
  page.on("pageerror", (error) => console.log(name, "ERROR", error.message));
  const start = Date.now();
  await page.goto("http://127.0.0.1:5199/lab/" + (found.get("page") ?? "index") + ".html?" + query);
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 15000 }).catch(() => console.log(name, "timeout"));
  await page.screenshot({ path: out + "/" + name + ".png" });
  console.log(name, Date.now() - start, "ms");
  await page.close();
}
await browser.close();
