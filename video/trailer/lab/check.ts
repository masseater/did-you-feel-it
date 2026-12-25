import { flags, launch } from "../build/rig.ts";

type Lab = { film: { draw: (now: number, w: number, h: number) => void; stage: { gl: WebGL2RenderingContext }; score: { seconds: number } } };

const COLUMNS = 32;
const ROWS = 18;
const STEP = 0.1;
const MANY = 3;

const given = flags(process.argv.slice(2));
const workers = given.number("workers", 4);
const fps = given.number("fps", 24);
const only = given.text("shape", "");
const shapes = [["wide", 480, 270], ["tall", 270, 480]].filter(([name]) => !only || name === only) as Array<[string, number, number]>;
const browser = await launch();
const errors: string[] = [];

const open = async () => {
  const page = await browser.newPage({ viewport: { width: 200, height: 200 } });
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:5299/trailer/lab/film.html");
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60000 });
  return page;
};

const pages = await Promise.all(Array.from({ length: workers }, open));
const seconds = await pages[0]!.evaluate(() => (window as unknown as Lab).film.score.seconds);

const looked = async (page: (typeof pages)[number], w: number, h: number, times: number[]) =>
  page.evaluate(
    ([w, h, times, columns, rows]) => {
      const { film } = window as unknown as Lab;
      const { gl } = film.stage;
      const bytes = new Uint8Array(w * h * 4);
      const linear = Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
      return times.map((sec) => {
        film.draw(sec, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        const sums = new Array<number>(columns * rows).fill(0);
        const counts = new Array<number>(columns * rows).fill(0);
        let hash = 2166136261;
        for (let y = 0; y < h; y++) {
          const row = Math.floor((y / h) * rows) * columns;
          for (let x = 0; x < w; x++) {
            const at = (y * w + x) * 4;
            const cell = row + Math.floor((x / w) * columns);
            const [r, g, b] = [bytes[at]!, bytes[at + 1]!, bytes[at + 2]!];
            sums[cell]! += 0.2126 * linear[r]! + 0.7152 * linear[g]! + 0.0722 * linear[b]!;
            counts[cell]!++;
            hash = Math.imul(hash ^ (r + g * 256 + b * 65536), 16777619);
          }
        }
        return { hash, cells: sums.map((sum, index) => Math.round((sum / counts[index]!) * 1e4) / 1e4) };
      });
    },
    [w, h, times, COLUMNS, ROWS] as const,
  );

const spread = async (w: number, h: number, times: number[]) => {
  const size = Math.ceil(times.length / (workers * 6));
  const parts = Array.from({ length: Math.ceil(times.length / size) }, (_, index) => times.slice(index * size, (index + 1) * size));
  const found: Array<Awaited<ReturnType<typeof looked>>> = [];
  const queue = parts.map((part, index) => ({ part, index }));
  await Promise.all(
    pages.map(async (page) => {
      for (let job = queue.shift(); job; job = queue.shift()) found[job.index] = await looked(page, w, h, job.part);
    }),
  );
  return found.flat();
};

const flashes = (values: number[]) => {
  const turns: number[] = [];
  let [low, high] = [values[0]!, values[0]!];
  let way = 0;
  values.forEach((value, index) => {
    if (way >= 0 && value > high) high = value;
    if (way <= 0 && value < low) low = value;
    if (way <= 0 && value - low >= STEP && low < 0.8) {
      turns.push(index);
      way = 1;
      high = value;
    } else if (way >= 0 && high - value >= STEP && value < 0.8) {
      turns.push(index);
      way = -1;
      low = value;
    }
  });
  return turns;
};

let failed = false;
for (const [name, w, h] of shapes) {
  const times = Array.from({ length: Math.floor(seconds * fps) }, (_, index) => index / fps);
  const frames = await spread(w, h, times);
  const turns = Array.from({ length: COLUMNS * ROWS }, (_, cell) => flashes(frames.map((frame) => frame.cells[cell]!)));
  let worst = { share: 0, at: 0, most: 0 };
  for (let from = 0; from < times.length; from += Math.round(fps / 6)) {
    const many = turns.map((list) => Math.floor(list.filter((index) => index >= from && index < from + fps).length / 2));
    for (let row = 0; row + 6 <= ROWS; row += 2) {
      for (let column = 0; column + 10 <= COLUMNS; column += 2) {
        let count = 0;
        for (let y = row; y < row + 6; y++) for (let x = column; x < column + 10; x++) if (many[y * COLUMNS + x]! > MANY) count++;
        if (count / 60 > worst.share) worst = { share: count / 60, at: from / fps, most: Math.max(...many) };
      }
    }
  }
  const mean = frames.map((frame) => frame.cells.reduce((sum, value) => sum + value, 0) / frame.cells.length);
  const jumps = mean.map((value, index) => (index ? Math.abs(value - mean[index - 1]!) : 0));
  const top = jumps.map((jump, index) => ({ jump, sec: index / fps })).sort((a, b) => b.jump - a.jump).slice(0, 4);
  const dark = mean.reduce((sum, value) => sum + value, 0) / mean.length;
  console.log(name, frames.length, "frames; worst third of the screen flashing over", MANY, "times a second:", Math.round(worst.share * 100) + "% at", worst.at.toFixed(1), "s; mean light", dark.toFixed(4), "; largest jumps", top.map(({ jump, sec }) => jump.toFixed(3) + "@" + sec.toFixed(2)).join(" "));
  if (worst.share >= 0.25) failed = true;
  const picks = Array.from({ length: 28 }, (_, index) => ((index * 0.6180339887 + 0.13) % 1) * (seconds - 1.6));
  const [ahead, back] = await Promise.all([looked(pages[0]!, w, h, picks), looked(pages[1 % workers]!, w, h, picks.toReversed())]);
  const apart = picks.filter((_, index) => ahead[index]!.hash !== back[picks.length - 1 - index]!.hash);
  console.log(name, picks.length, "moments drawn in two orders:", apart.length ? "differ at " + apart.map((sec) => sec.toFixed(2)).join(" ") : "identical");
  if (apart.length) failed = true;
}
console.log(errors.length ? "errors: " + [...new Set(errors)].join(" | ") : "no errors");
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
