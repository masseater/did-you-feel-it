import { flags, launch } from "../build/rig.ts";
import { BUSY, flashesOf, lightOf, MOST, tellOf, type Flash } from "./flashes.ts";

const SIDE = 8;
const PIECE = 15;

const given = flags(process.argv.slice(2));
const address = "http://127.0.0.1:5299" + given.text("page", "/trailer/lab/film.html");
const shape = given.text("shape", "wide");
const fps = given.number("fps", 30);
const workers = given.number("workers", 3);
const least = given.number("least", 0);
const close = given.number("close", 0);
const terse = given.on("terse");
const [w, h] = shape === "wide" ? [768, 432] : [432, 768];
const [across, high] = [w / SIDE, h / SIDE];

type Shared = { paint: (sec: number, w: number, h: number) => void; film: { camera: { cutTimes: number[]; shot: (now: number, layout: object) => { zoom: number } }; closing: { dark: number } } };
type Span = { from: number; to: number };

const browser = await launch();
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 200, height: 200 } });
  page.on("pageerror", (error) => console.log("ERROR", error.message));
  await page.goto(address);
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 90000 });
  return page;
};
const first = await open();
const { times, zooms } = await first.evaluate(
    ([w, h]) => {
      const { film } = window as unknown as Shared;
      const times = [0.12, ...film.camera.cutTimes, film.closing.dark];
      const layout = { w, h, tall: h > w, unit: 1 };
      return { times, zooms: times.slice(0, -1).map((from, index) => film.camera.shot((from + times[index + 1]!) / 2, layout).zoom) };
    },
    [w, h] as const,
  );
const spans: Span[] = given.rest.length
  ? given.rest.map((arg) => {
      const [from, to] = arg.split("-").map(Number) as [number, number];
      return { from, to };
    })
  : times.slice(0, -1).flatMap((from, index) => {
      const to = Math.min(times[index + 1]!, times.at(-1)!);
      return to - from > least && zooms[index]! >= close ? [{ from: Math.max(0, Math.max(from, to - 1.2)), to }] : [];
    });

const grids = spans.map(() => [] as Uint8Array[]);
const queue = spans.flatMap(({ from, to }, span) => {
  const count = Math.max(2, Math.round((to - from) * fps));
  return Array.from({ length: Math.ceil(count / PIECE) }, (_, piece) => ({ span, first: piece * PIECE, times: Array.from({ length: Math.min(PIECE, count - piece * PIECE) }, (_, index) => from + (piece * PIECE + index + 0.5) / fps) }));
});
await Promise.all(
  Array.from({ length: Math.min(workers, queue.length) }, async (_, index) => {
    const page = index ? await open() : first;
    for (let job = queue.shift(); job; job = queue.shift()) {
      const coded = await page.evaluate(
        ([times, w, h, side, light]) => {
          const gl = (document.getElementById("c") as HTMLCanvasElement).getContext("webgl2")!;
          const { paint } = window as unknown as Shared;
          const bytes = new Uint8Array(w * h * 4);
          const [across, high] = [w / side, h / side];
          const made = new Uint8Array(across * high * times.length);
          times.forEach((sec, frame) => {
            paint(sec, w, h);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
            const sums = new Float32Array(across * high);
            for (let y = 0; y < h; y += 2) {
              const row = Math.floor(y / side) * across;
              for (let x = 0; x < w; x += 2) {
                const at = (y * w + x) * 4;
                const value = (bytes[at]! + bytes[at + 4]! + bytes[at + w * 4]! + bytes[at + w * 4 + 4]!) / 4;
                sums[row + Math.floor(x / side)]! += light[Math.round(value)]!;
              }
            }
            sums.forEach((sum, cell) => (made[frame * across * high + cell] = Math.round((sum / ((side * side) / 4)) * 255)));
          });
          let text = "";
          for (let at = 0; at < made.length; at += 0x8000) text += String.fromCharCode(...made.subarray(at, at + 0x8000));
          return btoa(text);
        },
        [job.times, w, h, SIDE, [...lightOf]] as const,
      );
      const made = Buffer.from(coded, "base64");
      job.times.forEach((_, frame) => (grids[job.span]![job.first + frame] = new Uint8Array(made.subarray(frame * across * high, (frame + 1) * across * high))));
    }
    await page.close();
  }),
);
await browser.close();

const found = grids.map((frames) => flashesOf(frames, fps, across, high));
const worst = (flashes: Flash[]) => ({ together: Math.max(...flashes.map((one) => one.together)), busy: Math.max(...flashes.map((one) => one.busy)) });
let bad = 0;
found.forEach((flashes, index) => {
  const { from, to } = spans[index]!;
  const { together, busy } = worst(flashes);
  const over = together > MOST || busy > BUSY;
  bad += Number(over);
  if (!over && terse) return;
  console.log(shape, from.toFixed(2) + "-" + to.toFixed(2), "together " + together, "busy " + Math.round(busy * 100) + "%", over ? "OVER" : "");
  if (given.rest.length) for (const line of tellOf(flashes, fps)) console.log("  " + line);
});
const all = worst(found.flat());
console.log(address.split("/").slice(3).join("/"), shape, spans.length + " spans,", bad + " over the limit; most together " + all.together + ", most busy " + Math.round(all.busy * 100) + "%");
if (bad) process.exitCode = 1;
