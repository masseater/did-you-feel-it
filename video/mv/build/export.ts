import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { ALBUM, CAUTION, DRAWN, MAKER, MOTION, QUAKES, TITLE } from "../src/player/words.ts";
import { flags, HOME, openFilm, pack, readSong, songFile, summer, type Browser } from "./rig.ts";
import { openWire } from "./wire.ts";

const SHAPES: Record<string, [number, number]> = { wide: [1920, 1080], tall: [1080, 1920] };
const TRIES = 3;
const ALONE = 2.5;
const RISE = 1.35;
const LOOKS = 8;
const HOLD = 2.5;

type Part = { name: string; from: number; to: number };
type Shot = { index: number; first: number; count: number; file: string };

const { text, number, on } = flags(process.argv.slice(2));
const shape = text("shape", "wide");
const [w, h] = SHAPES[shape] ?? (shape.split("x").map(Number) as [number, number]);
const fps = number("fps", 60);
const crf = number("crf", 20);
const workers = number("workers", 1);
const chunk = number("chunk", 240);
const preset = text("preset", "medium");
const track = text("track", "");
const music = resolve(text("song", "") || songFile(track, "master.wav", "master.mp3"));
const song = readSong(track);
const drawn = Math.ceil(song.seconds * fps - 1e-6);
const frames = drawn + Math.round(HOLD * fps);
const chunks = Math.ceil(frames / chunk);
const low = Math.max(0, Math.floor((number("from", 0) * fps + 1e-6) / chunk));
const high = Math.min(chunks, Math.ceil((number("to", frames / fps) * fps - 1e-6) / chunk));
const again = on("again");
const label = shape + "-" + fps + (low > 0 || high < chunks ? "-" + ((low * chunk) / fps).toFixed(0) + "-" + Math.min(frames / fps, (high * chunk) / fps).toFixed(0) : "");
const out = resolve(text("out", HOME + "dist/film-" + label + ".mp4"));
const place = w + "x" + h + "-" + fps + (chunk === 240 ? "" : "-" + chunk) + "/";
const store = HOME + "dist/film/" + place;
const keep = text("keep", "");
const depot = keep && resolve(keep) + "/" + place;

const COLOURS = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"];
const CODING = ["-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-aq-mode", "3", "-profile:v", "high", "-g", String(fps * 2), ...COLOURS];
const FILTER = "vflip,scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p";

const run = (command: string, args: string[], input?: Buffer) => {
  const done = spawnSync(command, args, { input, maxBuffer: 2 ** 31 - 1 });
  if (done.status !== 0) throw new Error(command + " " + (done.error?.message ?? done.stderr.toString().slice(-2000)));
  return done.stdout;
};
const ffmpeg = (...args: string[]) => run("ffmpeg", ["-v", "error", "-y", ...args]);
const clear = (folder: string, index: number, except: string) => {
  for (const old of readdirSync(folder)) if (old.startsWith(String(index).padStart(4, "0") + "-") && old.endsWith(".mp4") && old !== basename(except)) rmSync(folder + old);
};
const bring = (from: string, to: string) => {
  copyFileSync(from, to + ".part");
  if (statSync(to + ".part").size < statSync(from).size) throw new Error("the copy of " + from + " is not whole");
  renameSync(to + ".part", to);
};
const spell = (seconds: number) => (seconds < 90 ? seconds.toFixed(0) + " s" : seconds < 5400 ? (seconds / 60).toFixed(0) + " min" : (seconds / 3600).toFixed(1) + " h");

const sound = (from: number, to: number) => {
  const file = store + "sound-" + from + "-" + to + ".m4a";
  const wav = (gain: number) => ffmpeg("-i", music, "-af", "atrim=start=" + from + ":end=" + to + ",asetpts=PTS-STARTPTS,apad=whole_dur=" + (to - from) + ",volume=" + gain.toFixed(3) + "dB", "-c:a", "pcm_s24le", "-f", "wav", "-");
  const loudest = () => {
    return 20 * Math.log10(floats(ffmpeg("-i", file, "-f", "f32le", "-")).reduce((most, value) => Math.max(most, Math.abs(value)), 1e-9));
  };
  let gain = 0;
  for (let peak = Infinity; peak > -0.05; gain -= Math.max(0, peak + 0.15)) {
    run("fdkaac", ["-S", "-I", "-b", "320000", "-w", "20000", "-G", "2", "-o", file, "-"], wav(gain));
    peak = loudest();
  }
  return file;
};

const record = async (shots: Shot[], code: string) => {
  const wire = await openWire();
  const start = Date.now();
  const queue = [...shots];
  const all = shots.reduce((sum, shot) => sum + shot.count, 0);
  let ready = 0;
  const shoot = async (browser: Awaited<ReturnType<typeof openFilm>>, shot: Shot) => {
    const part = shot.file.replace(/\.mp4$/, ".part");
    const coder = spawn("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pixel_format", "rgba", "-video_size", w + "x" + h, "-framerate", String(fps), "-i", "-", "-vf", FILTER, ...CODING, "-threads", "2", "-video_track_timescale", String(fps * 1000), "-f", "mp4", part], { stdio: ["pipe", "ignore", "pipe"] });
    let words = "";
    coder.stderr.on("data", (chunk) => (words += String(chunk)));
    coder.stdin.on("error", () => {});
    const closed = new Promise<number | null>((done) => coder.on("close", done));
    try {
      const got = wire.into(String(shot.index), coder.stdin);
      got.catch(() => {});
      const times = Array.from({ length: shot.count }, (_, index) => (Math.min(shot.first + index, drawn - 1) + 0.5) / fps);
      await browser.page.evaluate((job) => (window as unknown as { shoot: (job: unknown) => Promise<void> }).shoot(job), { url: wire.url + shot.index, times, w, h });
      if ((await got) !== shot.count * w * h * 4) throw new Error("frames were lost on the way");
      coder.stdin.end();
      if ((await closed) !== 0) throw new Error("ffmpeg " + words);
    } catch (error) {
      coder.kill();
      throw error;
    }
    renameSync(part, shot.file);
    clear(store, shot.index, shot.file);
    if (!depot) return;
    bring(shot.file, depot + basename(shot.file));
    clear(depot, shot.index, shot.file);
  };
  const work = async () => {
    let film: Awaited<ReturnType<typeof openFilm>> | undefined;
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
      console.log("chunk " + String(shot.index).padStart(3) + "  " + (shot.first / fps).toFixed(1).padStart(5) + " s  " + (statSync(shot.file).size / 1e6).toFixed(1) + " MB  " + speed.toFixed(2) + " frames/s  " + ((ready / all) * 100).toFixed(0) + " %  left " + spell((all - ready) / speed));
    }
    await film?.browser.close();
  };
  try {
    await Promise.all(Array.from({ length: Math.min(workers, shots.length) }, work));
  } finally {
    wire.close();
  }
  return ready / ((Date.now() - start) / 1000);
};

const floats = (bytes: Buffer) => new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

const drums = (from: number, to: number) => {
  const all = Object.values(song.parts).flat().map((hit) => hit.sec).toSorted((a, b) => a - b);
  const found = (names: string[]) =>
    names
      .flatMap((name) => song.hits(name, { from: from + 0.1, to: to - 0.3 }).map(({ sec }) => ({ name, sec, before: all.findLast((one) => one < sec - 0.004) ?? sec - 1, after: all.find((one) => one > sec + 0.004) ?? sec + 1 })))
      .filter(({ sec, before, after }) => Math.min(sec - before, after - sec) > ALONE / fps)
      .toSorted((a, b) => b.sec - b.before - (a.sec - a.before));
  const loud = found(["kick", "snare", "knock"]);
  return [...loud, ...(loud.length < 3 ? found(["quakes"]) : [])].slice(0, LOOKS * 4);
};

const lateness = (from: number, to: number) => {
  const RATE = 48000;
  const long = Math.min(1, (to - from) / 2);
  const at = Math.max(0.1, (to - from) / 2 - long / 2);
  const cut = (file: string, start: number, seconds: number) => floats(ffmpeg("-ss", String(start), "-t", String(seconds), "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"));
  const source = cut(music, from + at, long);
  const heard = cut(out, at - 0.06, long + 0.12);
  let best = { score: -Infinity, lag: 0 };
  for (let lag = 0; lag < heard.length - source.length; lag++) {
    let score = 0;
    for (let index = 0; index < source.length; index += 3) score += source[index]! * heard[lag + index]!;
    if (score > best.score) best = { score, lag };
  }
  return best.lag / RATE - 0.06;
};

const align = (from: number, to: number) => {
  const [wide, high] = [Math.round(w / 4), Math.round(h / 4)];
  const size = wide * high;
  const late = lateness(from, to);
  console.log("      the song is " + (late * 1000).toFixed(2) + " ms late against " + music);
  const misses: number[] = [];
  for (const { name, sec, before, after } of drums(from, to)) {
    if (misses.length === LOOKS) break;
    const first = Math.max(0, Math.floor((sec - from) * fps) - 5);
    const seen = ffmpeg("-ss", String((first - 0.25) / fps), "-i", out, "-frames:v", "12", "-vf", "scale=" + wide + ":" + high + ":flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-");
    const moves = [0];
    let best = { rise: 0, time: 0 };
    for (let index = 1; index < seen.length / size; index++) {
      const time = from + (first + index) / fps;
      let move = 0;
      for (let pixel = 0; pixel < size; pixel++) move += Math.abs(seen[index * size + pixel]! - seen[(index - 1) * size + pixel]!);
      moves.push(move);
      const rise = move / Math.max(1, moves[index - 1]!, moves[index - 2] ?? Infinity);
      if (time >= before + 1.5 / fps && time <= after - 0.5 / fps && rise > best.rise) best = { rise, time };
    }
    if (best.rise < RISE) continue;
    misses.push(Math.abs((best.time - sec - late) * fps));
    console.log("      " + name.padEnd(6) + " at " + sec.toFixed(3).padStart(7) + " s, picture " + ((best.time - sec - late) * fps).toFixed(2).padStart(5) + " frames after the sound");
  }
  const middle = misses.toSorted((a, b) => a - b)[misses.length >> 1] ?? 0;
  if (Math.abs(late) > 0.002 || middle > 2) throw new Error("sound and picture are apart");
  return misses.length ? "median " + middle.toFixed(2) + " frames, most " + Math.max(...misses).toFixed(2) : "no hit stands out here, so the picture was not compared";
};

mkdirSync(store, { recursive: true });
const pack_ = await pack("build/shoot.ts");
const probe = await openFilm(pack_.code, (line) => console.log(line));
const { scenes, renderer } = await probe.page.evaluate(() => {
  const { scenes, renderer } = window as unknown as { scenes: Array<{ name: string; from: number; to: number }>; renderer: string };
  return { scenes, renderer };
});
await (probe.browser as Browser).close();
const sum = summer(pack_, "build/shoot.ts", scenes.map((scene) => scene.name));
const shots = Array.from({ length: high - low }, (_, order): Shot => {
  const index = low + order;
  const first = index * chunk;
  const count = Math.min(chunk, frames - first);
  const used = scenes.filter((scene: Part) => scene.from <= (first + count) / fps && scene.to >= Math.min(first / fps, song.seconds)).map((scene) => scene.name);
  return { index, first, count, file: store + String(index).padStart(4, "0") + "-" + sum(used, first, count, fps, w, h, CODING, FILTER, renderer) + ".mp4" };
});
if (depot) {
  mkdirSync(depot, { recursive: true });
  const there = new Set(readdirSync(depot));
  for (const { file } of again ? [] : shots) {
    if (existsSync(file) && !there.has(basename(file))) bring(file, depot + basename(file));
    if (!existsSync(file) && there.has(basename(file))) bring(depot + basename(file), file);
  }
}
const missing = shots.filter((shot) => again || !existsSync(shot.file));
const total = shots.reduce((sum, shot) => sum + shot.count, 0);
const from = (low * chunk) / fps;
const to = from + total / fps;
console.log("film  " + w + "x" + h + " at " + fps + " fps, " + from.toFixed(1) + " to " + to.toFixed(1) + " s, " + total + " frames, " + (shots.length - missing.length) + " of " + shots.length + " chunks already drawn, " + renderer);
if (missing.length) {
  const speed = await record(missing, pack_.code);
  console.log("speed " + speed.toFixed(2) + " frames/s with " + workers + " worker" + (workers > 1 ? "s" : "") + ", the whole film would take " + spell(frames / speed));
}
const list = store + "list-" + low + "-" + high + ".txt";
writeFileSync(list, shots.map((shot) => "file '" + shot.file + "'").join("\n"));
ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-i", sound(from, to), "-map", "0:v", "-map", "1:a", "-c", "copy", "-movflags", "+faststart", "-video_track_timescale", String(fps * 1000), "-metadata", "title=" + TITLE, "-metadata", "artist=" + MAKER, "-metadata", "album=" + ALBUM, "-metadata", "comment=" + [CAUTION, MOTION, QUAKES, DRAWN].join(" "), out);
const told = JSON.parse(run("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=codec_type,nb_read_packets,start_time,duration", "-of", "json", out]).toString()) as { streams: Array<{ codec_type: string; nb_read_packets: string; start_time: string; duration: string }> };
for (const stream of told.streams) console.log("      " + stream.codec_type + " starts at " + Number(stream.start_time).toFixed(4) + " s, lasts " + Number(stream.duration).toFixed(3) + " s, " + stream.nb_read_packets + " packets");
if (Number(told.streams[0]!.nb_read_packets) !== total) throw new Error("the film has " + told.streams[0]!.nb_read_packets + " frames instead of " + total);
console.log("align");
console.log("      " + align(from, to));
console.log("done  " + out + " " + (statSync(out).size / 1e6).toFixed(1) + " MB");
