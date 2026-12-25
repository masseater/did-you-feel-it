import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const here = new URL("./", import.meta.url).pathname;
const drafts = here + "../../tracks/02/out/";
mkdirSync(here + "shots", { recursive: true });

type Event = { sec: number; bar: number; vel: number };
const events = JSON.parse(readFileSync(drafts + "events.json", "utf8")) as { parts: Record<string, { events?: Event[] }> };
const from = 52 * (240 / 174);
const to = from + 12;
const pick = (name: string) => (events.parts[name]?.events ?? []).filter((event) => event.sec >= from && event.sec < to);
const hits = [
  ...["kick", "snare"].flatMap((name) => pick(name).filter((event) => event.vel > 0.5).map((event) => ({ sec: event.sec, kind: "main" }))),
  ...["bass"].flatMap((name) => pick(name).map((event) => ({ sec: event.sec, kind: "small" }))),
].toSorted((first, second) => first.sec - second.sec);

const rate = 480;
const raw = execFileSync("ffmpeg", [
  "-v", "error", "-ss", String(from), "-t", "12", "-i", drafts + "draft.mp3",
  "-af", "lowpass=f=70,lowpass=f=70", "-ac", "1", "-ar", String(rate), "-f", "f32le", "-",
]);
const wave = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
writeFileSync(
  here + "times.js",
  "const TIMES=" + JSON.stringify({ from, hits }) + ";const WAVE=" + JSON.stringify({ from, rate, values: Array.from(wave, (value) => Number(value.toFixed(3))) }) + ";",
);
writeFileSync(here + "figures.js", "const FIGURES=" + readFileSync(here + "figures.json", "utf8") + ";");

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--allow-file-access-from-files"] });
for (const shot of process.argv.slice(2)) {
  const [name, search] = shot.split("=", 1).concat(shot.slice(shot.indexOf("=") + 1));
  const params = new URLSearchParams(search);
  const page = await browser.newPage({ viewport: { width: Number(params.get("w") ?? 1920), height: Number(params.get("h") ?? 1080) }, deviceScaleFactor: 1 });
  page.on("console", (message) => console.log(name, message.text()));
  page.on("pageerror", (error) => console.log(name, error.message));
  await page.goto("file://" + here + "look.html?" + search);
  await page.waitForFunction(() => document.title.startsWith("drawn"), undefined, { timeout: 12000 }).catch(() => undefined);
  console.log(name, await page.title());
  await page.screenshot({ path: here + "shots/" + name + ".png" });
  await page.close();
}
await browser.close();
