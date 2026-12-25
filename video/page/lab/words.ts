import { launch } from "../../trailer/build/rig.ts";

const LEAST = 0.9;
const SHAPES = { wide: [1920, 1080], tall: [1080, 1920] } as const;

type Read = { text: string; written: number; first: number; all: number };

const tracks = process.argv.length > 2 ? process.argv.slice(2).map(Number) : Array.from({ length: 12 }, (_, index) => index + 1);
const stamp = (sec: number) => Math.floor(sec / 60) + ":" + (sec % 60).toFixed(2).padStart(5, "0");
const browser = await launch();
let short = 0;
for (const track of tracks) {
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.log("ERROR", error.message));
  await page.goto("http://127.0.0.1:5299/page/lab/song.html?song=" + track);
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 180000 });
  const [wide, tall] = await page.evaluate((shapes) => shapes.map(([w, h]) => (window as unknown as { readable: (w: number, h: number) => Read[] }).readable(w, h)), Object.values(SHAPES));
  wide!.forEach(({ text, written, first, all }, index) => {
    const other = tall![index]!;
    const over = Math.min(all, other.all) < LEAST;
    short += Number(over);
    console.log(track, stamp(written), text, "| wide", first.toFixed(2), all.toFixed(2), "| tall", other.first.toFixed(2), other.all.toFixed(2), over ? "SHORT" : "");
  });
  await page.close();
}
await browser.close();
console.log(short ? short + " questions are whole in view for less than " + LEAST + " s" : "every question stays whole in view for " + LEAST + " s");
if (short) process.exitCode = 1;
