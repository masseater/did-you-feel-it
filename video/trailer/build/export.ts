import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { openWire } from "../../mv/build/wire.ts";
import type { Film } from "../src/film.ts";
import { CLIPS, coded, digest, flags, HOME, launch, pack, SCORE } from "./rig.ts";
import { find, SHARED } from "./score.ts";

const SHAPES: Record<string, [number, number]> = { wide: [1920, 1080], tall: [1080, 1920] };
const TRIES = 3;
const NAMES = ["-metadata", "title=Did You Feel It? (trailer)", "-metadata", "artist=Proof Mass", "-metadata", "album=Did You Feel It?"];

type Shot = { index: number; first: number; count: number; file: string };

const { text, number } = flags(process.argv.slice(2));
const shape = text("shape", "wide");
const [w, h] = SHAPES[shape] ?? (shape.split("x").map(Number) as [number, number]);
const fps = number("fps", 60);
const crf = number("crf", 17);
const workers = number("workers", 4);
const chunk = number("chunk", 240);
const preset = text("preset", "medium");
const music = resolve(text("sound", "") || find(SHARED + "/video/trailer/trailer.wav"));
const out = resolve(text("out", HOME + "dist/trailer-" + shape + ".mp4"));

const COLOURS = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"];
const CODING = ["-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-aq-mode", "3", "-profile:v", "high", "-g", String(fps * 2), ...COLOURS];
const FILTER = "vflip,scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p";

const run = (command: string, args: string[], input?: Buffer) => {
  const done = spawnSync(command, args, { input, maxBuffer: 2 ** 31 - 1 });
  if (done.status !== 0) throw new Error(command + " " + (done.error?.message ?? done.stderr.toString().slice(-2000)));
  return done.stdout;
};
const ffmpeg = (...args: string[]) => run("ffmpeg", ["-v", "error", "-y", ...args]);
const floats = (bytes: Buffer) => new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const spell = (seconds: number) => (seconds < 90 ? seconds.toFixed(0) + " s" : (seconds / 60).toFixed(0) + " min");

const openFilm = async (code: string, heard: (line: string) => void) => {
  const browser = await launch();
  const page = await browser.newPage();
  page.on("pageerror", (error) => heard(error.message));
  page.on("console", (message) => message.type() === "error" && heard(message.text()));
  await page.setContent("<body></body>");
  await page.evaluate(([score, clips]) => Object.assign(window, { score, clips }), [coded(SCORE), coded(CLIPS)] as const);
  await page.addScriptTag({ content: code });
  return { browser, page };
};
type Opened = Awaited<ReturnType<typeof openFilm>>;

const record = async (shots: Shot[], code: string) => {
  const wire = await openWire();
  const start = Date.now();
  const queue = [...shots];
  const all = shots.reduce((sum, shot) => sum + shot.count, 0);
  let ready = 0;
  const shoot = async ({ page }: Opened, shot: Shot) => {
    const part = shot.file.replace(/\.mp4$/, ".part");
    const coder = spawn("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pixel_format", "rgba", "-video_size", w + "x" + h, "-framerate", String(fps), "-i", "-", "-vf", FILTER, ...CODING, "-threads", "2", "-video_track_timescale", String(fps * 1000), "-f", "mp4", part], { stdio: ["pipe", "ignore", "pipe"] });
    let words = "";
    coder.stderr.on("data", (piece) => (words += String(piece)));
    coder.stdin.on("error", () => {});
    const closed = new Promise<number | null>((done) => coder.on("close", done));
    try {
      const got = wire.into(String(shot.index), coder.stdin);
      got.catch(() => {});
      const times = Array.from({ length: shot.count }, (_, index) => (shot.first + index + 0.5) / fps);
      await page.evaluate((job) => (window as unknown as { shoot: (job: unknown) => Promise<void> }).shoot(job), { url: wire.url + shot.index, times, w, h });
      if ((await got) !== shot.count * w * h * 4) throw new Error("frames were lost on the way");
      coder.stdin.end();
      if ((await closed) !== 0) throw new Error("ffmpeg " + words);
    } catch (error) {
      coder.kill();
      rmSync(part, { force: true });
      throw error;
    }
    renameSync(part, shot.file);
  };
  const work = async () => {
    let film: Opened | undefined;
    for (let shot = queue.shift(); shot; shot = queue.shift()) {
      for (let pass = 1; ; pass++) {
        const errors: string[] = [];
        try {
          film ??= await openFilm(code, (line) => errors.push(line));
          await shoot(film, shot);
          if (errors.length) throw new Error(errors.join("\n"));
          break;
        } catch (error) {
          await film?.browser.close().catch(() => {});
          film = undefined;
          if (pass === TRIES) throw error;
          console.log("chunk " + shot.index + " again: " + (error as Error).message.split("\n")[0]);
        }
      }
      ready += shot.count;
      const speed = ready / ((Date.now() - start) / 1000);
      console.log("chunk " + String(shot.index).padStart(3) + "  " + (shot.first / fps).toFixed(1).padStart(5) + " s  " + (statSync(shot.file).size / 1e6).toFixed(1) + " MB  " + speed.toFixed(2) + " frames/s  left " + spell((all - ready) / speed));
    }
    await film?.browser.close();
  };
  try {
    await Promise.all(Array.from({ length: Math.min(workers, shots.length) }, work));
  } finally {
    wire.close();
  }
};

const sound = (store: string, seconds: number) => {
  const file = store + "sound.m4a";
  const wav = (gain: number) => ffmpeg("-i", music, "-af", "apad=whole_dur=" + seconds + ",volume=" + gain.toFixed(3) + "dB", "-c:a", "pcm_s24le", "-f", "wav", "-");
  let gain = 0;
  for (let peak = Infinity; peak > -0.05; gain -= Math.max(0, peak + 0.15)) {
    run("fdkaac", ["-S", "-I", "-b", "320000", "-w", "20000", "-G", "2", "-o", file, "-"], wav(gain));
    peak = 20 * Math.log10(floats(ffmpeg("-i", file, "-f", "f32le", "-")).reduce((most, value) => Math.max(most, Math.abs(value)), 1e-9));
  }
  return file;
};

const probe = await (async () => {
  const code = await pack("build/shoot.ts");
  const film = await openFilm(code, (line) => console.log(line));
  const seconds = await film.page.evaluate(() => (window as unknown as { film: Film }).film.score.seconds);
  await film.browser.close();
  return { code, seconds };
})();
const frames = Math.ceil(probe.seconds * fps - 1e-6);
const key = digest(probe.code, readFileSync(SCORE), readFileSync(CLIPS), JSON.stringify([w, h, fps, chunk, CODING, FILTER])).slice(0, 12);
const store = HOME + "dist/film/" + w + "x" + h + "-" + fps + "-" + key + "/";
mkdirSync(store, { recursive: true });
mkdirSync(dirname(out), { recursive: true });
const shots = Array.from({ length: Math.ceil(frames / chunk) }, (_, index): Shot => ({ index, first: index * chunk, count: Math.min(chunk, frames - index * chunk), file: store + String(index).padStart(4, "0") + ".mp4" }));
const missing = shots.filter((shot) => !existsSync(shot.file));
console.log("film  " + w + "x" + h + " at " + fps + " fps, " + frames + " frames, " + (shots.length - missing.length) + " of " + shots.length + " chunks already drawn");
if (missing.length) await record(missing, probe.code);
const list = store + "list.txt";
writeFileSync(list, shots.map((shot) => "file '" + shot.file + "'").join("\n"));
ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-i", sound(store, frames / fps), "-map", "0:v", "-map", "1:a", "-c", "copy", "-movflags", "+faststart", "-video_track_timescale", String(fps * 1000), ...NAMES, out);
const told = JSON.parse(run("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=codec_type,nb_read_packets,start_time,duration", "-of", "json", out]).toString()) as { streams: Array<{ codec_type: string; nb_read_packets: string; start_time: string; duration: string }> };
for (const stream of told.streams) console.log("      " + stream.codec_type + " starts at " + Number(stream.start_time).toFixed(4) + " s, lasts " + Number(stream.duration).toFixed(3) + " s, " + stream.nb_read_packets + " packets");
if (Number(told.streams[0]!.nb_read_packets) !== frames) throw new Error("the film has " + told.streams[0]!.nb_read_packets + " frames instead of " + frames);
console.log("done  " + out + " " + (statSync(out).size / 1e6).toFixed(1) + " MB");
