import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { flags, launch, SCORE } from "../build/rig.ts";
import { find, SHARED } from "../build/score.ts";
import type { Film } from "../src/film.ts";
import { Score } from "../src/score.ts";

const COLUMNS = 32;
const ROWS = 18;
const STEP = 0.1;
const MANY = 3;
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
  const [w, h] = wide ? [320, 180] : [180, 320];
  const linear = Float64Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  const cells: number[][] = Array.from({ length: COLUMNS * ROWS }, () => []);
  const lights: number[] = [];
  const moves: number[] = [];
  let before: Buffer | undefined;
  const frames = await decoded(film, w, h, (frame) => {
    const sums = new Float64Array(COLUMNS * ROWS);
    const tally = new Uint32Array(256);
    let move = 0;
    for (let y = 0; y < h; y++) {
      const row = Math.floor((y / h) * ROWS) * COLUMNS;
      for (let x = 0; x < w; x++) {
        const value = frame[y * w + x]!;
        sums[row + Math.floor((x / w) * COLUMNS)]! += linear[value]!;
        tally[value]!++;
        if (before) move += Math.abs(value - before[y * w + x]!);
      }
    }
    sums.forEach((sum, cell) => cells[cell]!.push((sum * COLUMNS * ROWS) / (w * h)));
    let bright = 0;
    let level = 255;
    for (; level > 0 && bright < w * h * 0.005; level--) bright += tally[level]!;
    lights.push(level + 1);
    moves.push(move / (w * h));
    before = Buffer.from(frame);
  });
  const turns = cells.map(flashes);
  let worst = { share: 0, at: 0 };
  for (let from = 0; from < frames; from += Math.round(fps / 6)) {
    const many = turns.map((list) => Math.floor(list.filter((index) => index >= from && index < from + fps).length / 2));
    for (let row = 0; row + 6 <= ROWS; row += 2) {
      for (let column = 0; column + 10 <= COLUMNS; column += 2) {
        let count = 0;
        for (let y = row; y < row + 6; y++) for (let x = column; x < column + 10; x++) if (many[y * COLUMNS + x]! > MANY) count++;
        if (count / 60 > worst.share) worst = { share: count / 60, at: from / fps };
      }
    }
  }
  console.log(film, width + "x" + height, fps + " fps", frames + " frames");
  console.log("  flashing over " + MANY + " times a second covers at most " + Math.round(worst.share * 100) + "% of a third of the screen, at " + worst.at.toFixed(1) + " s");
  if (worst.share >= 0.25) process.exitCode = 1;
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
