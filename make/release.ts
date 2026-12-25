import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parentPort, Worker, workerData } from "node:worker_threads";
import { ALBUM, loudness, readWav, SR, tagsOf, toDb, truePeak, waitOf, writeMp3, type Stereo } from "../common/src/index.ts";
import type { Report } from "../common/src/check.ts";
import { ORDER, type Entry } from "./order.ts";

type Score = { title: string; bpm: number; durationSec: number };
type Cut = Entry & {
  place: number;
  title: string;
  bpm: number;
  wav: string;
  mp3: string;
  soundSec: number;
  gapSec: number;
  durationSec: number;
  lufs: number;
  truePeakDb: number;
  mp3GainDb: number;
};

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = join(ROOT, "release");
const SILENT_DB = -66;
const FADE_SEC = 0.5;
const PAUSE = 30;

const folderOf = (track: number): string => join(ROOT, "tracks", String(track).padStart(2, "0"), "out");
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

const lastSound = ({ left, right }: Stereo): number => {
  const window = Math.round(SR * 0.05);
  const floor = 10 ** (SILENT_DB / 20);
  for (let end = left.length; end > window; end -= window) {
    for (let index = end - window; index < end; index += 1) {
      if (Math.abs(left[index]!) > floor || Math.abs(right[index]!) > floor) return end;
    }
  }
  return left.length;
};

const sameUntil = (first: Stereo, second: Stereo, frames: number): boolean => {
  for (let index = 0; index < frames; index += 1) {
    if (first.left[index] !== second.left[index] || first.right[index] !== second.right[index]) return false;
  }
  return true;
};

const fileName = (track: number, title: string): string => String(track).padStart(2, "0") + " " + title.replaceAll("/", "-");

const scoreOf = (track: number): Score => {
  const folder = folderOf(track);
  const report = readJson<Pick<Report, "pass">>(join(folder, "report.json"));
  if (!report.pass) throw new Error(String(track) + "曲目の report.json に不合格の項目があります");
  return readJson<Score>(join(folder, "events.json"));
};

const release = (index: number, folder: string): Cut => {
  const entry = ORDER[index]!;
  const { title, bpm } = scoreOf(entry.track);
  const source = join(folderOf(entry.track), "master.wav");
  const master = readWav(source);
  const frames = master.left.length;
  const next = ORDER[(index + 1) % ORDER.length]!;
  const gapSec = entry.joined === true ? 0 : (waitOf(next.track) * PAUSE) / scoreOf(next.track).bpm;
  const fade = Math.round(FADE_SEC * SR);
  const end = entry.joined === true ? frames : Math.min(frames, lastSound(master) + fade);
  const total = end + Math.round(gapSec * SR);
  const shape =
    entry.joined === true
      ? "anull"
      : ["atrim=end_sample=" + String(end), "afade=t=out:ss=" + String(end - fade) + ":ns=" + String(fade), "apad=whole_len=" + String(total)].join(",");
  const name = fileName(index + 1, title);
  const wav = join("wav", name + ".wav");
  const mp3 = join("mp3", name + ".mp3");
  const place = { title, track: index + 1 };
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", source, "-af", shape, "-c:a", "pcm_s24le", "-map_metadata", "-1", ...tagsOf(place), join(folder, "cut.wav")]);
  const cut = readWav(join(folder, "cut.wav"));
  if (cut.left.length !== total) throw new Error(title + " の長さが合いません");
  if (!sameUntil(master, cut, entry.joined === true ? frames : end - fade)) throw new Error(title + " の音が変わっています");
  const cover = join(OUT, "cover.jpg");
  const mp3GainDb = writeMp3(join(folder, "cut.wav"), join(folder, "cut.mp3"), place, existsSync(cover) ? { cover } : {});
  writeFileSync(join(OUT, wav), readFileSync(join(folder, "cut.wav")));
  writeFileSync(join(OUT, mp3), readFileSync(join(folder, "cut.mp3")));
  const round = (value: number, digits: number): number => Number(value.toFixed(digits));
  return {
    ...entry,
    place: index + 1,
    title,
    bpm,
    wav,
    mp3,
    soundSec: round(end / SR, 3),
    gapSec: round(gapSec, 3),
    durationSec: round(total / SR, 3),
    lufs: round(loudness(cut).integrated, 2),
    truePeakDb: round(toDb(truePeak(cut)), 2),
    mp3GainDb: round(mp3GainDb, 2),
  };
};

if (parentPort !== null) {
  const port = parentPort;
  port.on("message", (index: number) => port.postMessage(release(index, workerData as string)));
} else {
  mkdirSync(join(OUT, "wav"), { recursive: true });
  mkdirSync(join(OUT, "mp3"), { recursive: true });
  const queue = ORDER.map((_, index) => index);
  const done: Cut[] = [];
  await Promise.all(
    Array.from(
      { length: Math.min(availableParallelism(), ORDER.length) },
      () =>
        new Promise<void>((settle, fail) => {
          const folder = mkdtempSync(join(tmpdir(), "release-"));
          const worker = new Worker(new URL(import.meta.url), { workerData: folder });
          worker.on("exit", () => {
            rmSync(folder, { recursive: true, force: true });
            settle();
          });
          const next = (): void => {
            const index = queue.shift();
            if (index === undefined) void worker.terminate();
            else worker.postMessage(index);
          };
          worker.on("message", (row: Cut) => {
            done[row.place - 1] = row;
            next();
          });
          worker.on("error", fail);
          next();
        }),
    ),
  );
  let startSec = 0;
  const tracks = done.map((row) => {
    const placed = { ...row, startSec: Number(startSec.toFixed(3)) };
    startSec += row.durationSec;
    return placed;
  });
  for (const row of tracks) {
    console.log(
      [
        fileName(row.place, row.title).padEnd(30),
        String(Math.floor(row.startSec / 60)).padStart(3) + ":" + String(Math.floor(row.startSec % 60)).padStart(2, "0"),
        "音 " + row.soundSec.toFixed(1) + " 秒",
        "次まで " + row.gapSec.toFixed(2) + " 秒",
        row.lufs.toFixed(2) + " LUFS",
        row.truePeakDb.toFixed(2) + " dBTP",
      ].join("  "),
    );
  }
  writeFileSync(join(OUT, "album.json"), JSON.stringify({ title: ALBUM.title, artist: ALBUM.artist, date: ALBUM.date, durationSec: Number(startSec.toFixed(3)), tracks }, null, 2) + "\n");
  writeFileSync(
    join(OUT, "Did You Feel It.m3u8"),
    ["#EXTM3U", "#PLAYLIST:" + ALBUM.title, ...tracks.flatMap((row) => ["#EXTINF:" + String(Math.round(row.durationSec)) + "," + ALBUM.artist + " - " + row.title, row.mp3])].join("\n") + "\n",
  );
  console.log("全体 " + String(Math.floor(startSec / 60)) + " 分 " + String(Math.round(startSec % 60)) + " 秒");
}
