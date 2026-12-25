import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { flags, launch, SCORE } from "../build/rig.ts";
import { find, SHARED } from "../build/score.ts";
import type { Film } from "../src/film.ts";
import { Score } from "../src/score.ts";

const SIDE = 4;
const MOST = 3;
const AREA = 0.25;
const RATE = 48000;

const given = flags(process.argv.slice(2));
const order = given.on("order");
const music = given.text("sound", "") || find(SHARED + "/video/trailer/trailer.wav");
const page = async (url: string) => {
  const browser = await launch();
  const tab = await browser.newPage({ viewport: { width: 200, height: 200 } });
  const errors: string[] = [];
  tab.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  tab.on("pageerror", (error) => errors.push(error.message));
  await tab.goto(url);
  await tab.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 60000 });
  return { browser, tab, errors };
};
const LAB = "http://127.0.0.1:5299/trailer/lab/film.html";

const hashes = async (times: number[], w: number, h: number) => {
  const { browser, tab, errors } = await page(LAB);
  const found = await tab.evaluate(
    ([times, w, h]) => {
      const { film } = window as unknown as { film: Film };
      const { gl } = film.stage;
      const bytes = new Uint8Array(w * h * 4);
      return times.map((sec) => {
        film.draw(sec, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        return bytes.reduce((hash, value) => Math.imul(hash ^ value, 16777619), 2166136261);
      });
    },
    [times, w, h] as const,
  );
  await browser.close();
  if (errors.length) throw new Error([...new Set(errors)].join(" | "));
  return found;
};

const raw = readFileSync(SCORE);
const score = new Score(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);

if (order) {
  const picks = Array.from({ length: 28 }, (_, index) => ((index * 0.6180339887 + 0.13) % 1) * (score.seconds - 1.6));
  for (const [w, h] of [[480, 270], [270, 480]] as const) {
    const [ahead, back] = await Promise.all([hashes(picks, w, h), hashes(picks.toReversed(), w, h)]);
    const apart = picks.filter((_, index) => ahead[index] !== back[picks.length - 1 - index]);
    console.log(w + "x" + h, picks.length, "moments drawn in two orders:", apart.length ? "differ at " + apart.map((sec) => sec.toFixed(2)).join(" ") : "identical");
    if (apart.length) process.exitCode = 1;
  }
}

const flashesOf = (grids: Uint8Array[], fps: number, wide: number, high: number) => {
  const count = wide * high;
  const [top, low, way] = [new Uint8Array(grids[0]!), new Uint8Array(grids[0]!), new Int8Array(count)];
  const lately = [1, -1].map(() => new Int32Array(count).fill(-99));
  const turns = Array.from({ length: fps }, () => new Uint8Array(count));
  const second = new Uint8Array(count);
  const [w, h] = [Math.round(wide * (wide > high ? 1 / 3 : 3 / 4)), Math.round(high / 3)];
  const fields: Array<{ x: number; y: number; w: number; h: number }> = [{ x: 0, y: 0, w: wide, h: high }];
  for (let y = 0; y + h <= high; y += 3) for (let x = 0; x + w <= wide; x += 3) fields.push({ x, y, w, h });
  const states = fields.map(() => ({ last: 0, marks: [] as number[] }));
  const sums = new Int32Array((wide + 1) * (high + 1));
  const near = Math.round(fps / 10);
  const shares = (test: (cell: number) => number) => {
    for (let y = 0, cell = 0; y < high; y++) for (let x = 0; x < wide; x++, cell++) sums[(y + 1) * (wide + 1) + x + 1] = test(cell) + sums[y * (wide + 1) + x + 1]! + sums[(y + 1) * (wide + 1) + x]! - sums[y * (wide + 1) + x]!;
    return fields.map((one) => (sums[(one.y + one.h) * (wide + 1) + one.x + one.w]! - sums[one.y * (wide + 1) + one.x + one.w]! - sums[(one.y + one.h) * (wide + 1) + one.x]! + sums[one.y * (wide + 1) + one.x]!) / one.w / one.h);
  };
  return grids.map((grid, frame) => {
    const slot = turns[frame % fps]!;
    for (let cell = 0; cell < count; cell++) {
      second[cell]! -= slot[cell]!;
      slot[cell] = 0;
      const value = grid[cell]!;
      if (value > top[cell]!) top[cell] = value;
      if (value < low[cell]!) low[cell] = value;
      const fell = way[cell]! >= 0 && top[cell]! - value >= 25.5 && value < 204;
      const rose = way[cell]! <= 0 && value - low[cell]! >= 25.5 && low[cell]! < 204;
      if (!fell && !rose) continue;
      way[cell] = rose ? 1 : -1;
      top[cell] = low[cell] = value;
      lately[rose ? 0 : 1]![cell] = frame;
      slot[cell] = 1;
      second[cell]!++;
    }
    const up = shares((cell) => Number(frame - lately[0]![cell]! < near));
    const down = shares((cell) => Number(frame - lately[1]![cell]! < near));
    const together = states.map((state, index) => {
      const turn = up[index]! >= AREA && up[index]! > down[index]! * 2 ? 1 : down[index]! >= AREA && down[index]! > up[index]! * 2 ? -1 : 0;
      if (turn && turn !== state.last) {
        state.last = turn;
        state.marks.push(frame);
      }
      while (state.marks[0]! <= frame - fps) state.marks.shift();
      return state.marks.length / 2;
    });
    let passing = 0;
    if (frame % 3 === 0) for (let level = 1; level < 60 && shares((cell) => Number(second[cell]! >= level)).some((share) => share >= AREA); level++) passing = level / 2;
    return { together: Math.max(...together), passing };
  });
};

const spansOf = (list: number[], fps: number, gap = 0.4) => {
  const spans: Array<{ from: number; to: number; most: number }> = [];
  list.forEach((value, index) => {
    if (!value) return;
    const span = spans.at(-1);
    if (span && index / fps - span.to < gap) Object.assign(span, { to: index / fps, most: Math.max(span.most, value) });
    else spans.push({ from: index / fps, to: index / fps, most: value });
  });
  return spans.map(({ from, to, most }) => from.toFixed(1) + "-" + to.toFixed(1) + " (" + most + ")").join(", ") || "never";
};

const decoded = (file: string, w: number, h: number, each: (frame: Buffer, index: number) => void) =>
  new Promise<number>((done, fail) => {
    const coder = spawn("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=" + w + ":" + h + ":flags=area:in_range=tv:out_range=pc", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    let rest = Buffer.alloc(0);
    let index = 0;
    coder.stdout.on("data", (piece: Buffer) => {
      rest = rest.length ? Buffer.concat([rest, piece]) : piece;
      while (rest.length >= w * h) {
        each(rest.subarray(0, w * h), index++);
        rest = rest.subarray(w * h);
      }
    });
    coder.on("error", fail);
    coder.on("close", (code) => (code === 0 ? done(index) : fail(new Error("ffmpeg " + code))));
  });

const sounded = (file: string, from: number, seconds: number) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(seconds), "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 2 ** 30 });
  return new Float32Array(run.stdout.buffer.slice(run.stdout.byteOffset, run.stdout.byteOffset + run.stdout.byteLength));
};

const lateness = (film: string, at: number) => {
  const source = sounded(music, at, 1);
  const heard = sounded(film, at - 0.06, 1.12);
  let best = { score: -Infinity, lag: 0 };
  for (let lag = 0; lag < heard.length - source.length; lag++) {
    let sum = 0;
    for (let index = 0; index < source.length; index += 3) sum += source[index]! * heard[lag + index]!;
    if (sum > best.score) best = { score: sum, lag };
  }
  return best.lag / RATE - 0.06;
};

const onset = (at: number) => {
  const reach = 0.06;
  const wave = sounded(music, at - reach, reach * 2);
  const cell = 24;
  const loud = Array.from({ length: Math.floor(wave.length / cell) }, (_, index) => Math.sqrt(wave.subarray(index * cell, (index + 1) * cell).reduce((sum, value) => sum + value * value, 0) / cell));
  const most = Math.max(...loud);
  const quiet = Math.max(...loud.slice(0, Math.floor(loud.length * 0.35)));
  return (loud.findIndex((value) => value > quiet + (most - quiet) * 0.25) * cell) / RATE - reach;
};

for (const film of given.rest) {
  const told = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height,avg_frame_rate", "-of", "json", film]).stdout.toString()) as { streams: Array<{ width: number; height: number; avg_frame_rate: string }> };
  const { width, height, avg_frame_rate } = told.streams[0]!;
  const [up, down] = avg_frame_rate.split("/").map(Number) as [number, number];
  const fps = up / down;
  const wide = width >= height;
  const [w, h] = wide ? [384, 216] : [216, 384];
  const [across, tall] = [w / SIDE, h / SIDE];
  const linear = Float64Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  const grids: Uint8Array[] = [];
  const lights: number[] = [];
  const moves: number[] = [];
  let before: Buffer | undefined;
  const frames = await decoded(film, w, h, (frame) => {
    const sums = new Float32Array(across * tall);
    const tally = new Uint32Array(256);
    let move = 0;
    for (let y = 0; y < h; y++) {
      const row = Math.floor(y / SIDE) * across;
      for (let x = 0; x < w; x++) {
        const value = frame[y * w + x]!;
        sums[row + Math.floor(x / SIDE)]! += linear[value]!;
        tally[value]!++;
        if (before) move += Math.abs(value - before[y * w + x]!);
      }
    }
    grids.push(Uint8Array.from(sums, (sum) => Math.round((sum / SIDE / SIDE) * 255)));
    let bright = 0;
    let level = 255;
    for (; level > 0 && bright < w * h * 0.005; level--) bright += tally[level]!;
    lights.push(level + 1);
    moves.push(move / (w * h));
    before = Buffer.from(frame);
  });
  const found = flashesOf(grids, Math.round(fps), across, tall);
  console.log(film, width + "x" + height, fps + " fps", frames + " frames");
  console.log("  a quarter of the field flashes as one at most " + Math.max(...found.map((one) => one.together)) + " times a second; more than " + MOST + ": " + spansOf(found.map((one) => (one.together > MOST ? one.together : 0)), fps));
  console.log("  strokes pass one spot more than " + MOST + " times a second: " + spansOf(found.map((one) => (one.passing > MOST ? one.passing : 0)), fps));
  if (found.some((one) => one.together > MOST)) process.exitCode = 1;
  const last = Math.floor((score.extras.find((extra) => extra.kind === "sea")?.until ?? score.seconds) * fps) - 2;
  const dim = lights.slice(0, last).map((light, index) => ({ light, sec: index / fps })).filter(({ light }) => light < 170);
  const spans: Array<{ from: number; to: number; low: number }> = [];
  for (const { light, sec } of dim) {
    const span = spans.at(-1);
    if (span && sec - span.to < 0.1) Object.assign(span, { to: sec, low: Math.min(span.low, light) });
    else spans.push({ from: sec, to: sec, low: light });
  }
  console.log("  brightest half percent under 170 for " + ((dim.length / last) * 100).toFixed(1) + "% of the film: " + spans.filter((span) => span.to - span.from > 0.4).map(({ from, to, low }) => from.toFixed(1) + "-" + to.toFixed(1) + " (" + low + ")").join(", "));
  const late = lateness(film, 60);
  console.log("  sound " + (late * 1000).toFixed(2) + " ms after " + music);
  const marks = score.rows.flatMap((row, line) => [...(row.wait ? [{ name: "knock " + (line + 1), sec: row.knock }] : []), { name: "drop " + (line + 1), sec: row.drop }]);
  const misses = marks.map(({ name, sec }) => {
    const first = Math.ceil((sec - 0.07) * fps);
    const near = moves.slice(first, first + Math.ceil(0.14 * fps));
    const found = first + near.indexOf(Math.max(...near));
    const miss = (found / fps - sec - late) * fps;
    console.log("  " + name.padEnd(9) + sec.toFixed(3).padStart(8) + " s: sound " + (onset(sec) * 1000).toFixed(1).padStart(6) + " ms, picture " + miss.toFixed(2).padStart(6) + " frames");
    return Math.abs(miss);
  });
  if (Math.max(...misses) > 2 || Math.abs(late) > 0.002) process.exitCode = 1;
}
