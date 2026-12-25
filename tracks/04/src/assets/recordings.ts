import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fade, highpass, lowpass, normalize, readAudio, SR, toStereo, varispeed, writeWav, type Stereo } from "../../../../common/src/index.ts";
import { readMiniseed } from "./miniseed.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ASSETS = join(ROOT, "assets");
const DOWNLOADS = join(ROOT, ".cache", "downloads");

const LUNAR_DAY_MS = 24.8412 * 3600000;
const LUNAR_DAYS = 32;
const EVENT_START = Date.parse("2025-09-16T07:00:00Z");
const EVENT_END = EVENT_START + LUNAR_DAYS * LUNAR_DAY_MS;

const TRACE_START = "2025-10-03T07:47:00";
const TRACE_END = "2025-10-03T09:38:00";
const SPEED = 150;
const STATIONS = { west: "B003", center: "B005", east: "B001" } as const;

const BREATHS: ReadonlyArray<readonly [name: string, from: number, to: number]> = [
  ["in-1", 1.15, 2.75],
  ["out-1", 2.72, 4.7],
  ["in-2", 5.55, 7.28],
  ["out-2", 7.22, 9.1],
  ["in-3", 9.95, 11.62],
  ["out-3", 11.6, 13.6],
  ["in-4", 14.05, 16.05],
  ["out-4", 16.2, 18.4],
];

const day = (time: number): string => new Date(time).toISOString().slice(0, 19);

const CATALOGUE = "https://tremorapi.pnsn.org/api/v3.0/events?starttime=" + day(EVENT_START) + "&endtime=" + day(EVENT_END) + "&format=csv";
const BREATHING = "https://cdn.freesound.org/previews/318/318611_1198112-hq.ogg";
const seismogram = (station: string): string =>
  "https://service.earthscope.org/fdsnws/dataselect/1/query?net=PB&sta=" + station + "&loc=--&cha=EHZ&starttime=" + TRACE_START + "&endtime=" + TRACE_END;

const download = (url: string, name: string): string => {
  const file = join(DOWNLOADS, name);
  if (!existsSync(file)) {
    mkdirSync(DOWNLOADS, { recursive: true });
    execFileSync("curl", ["-sS", "-L", "--fail", "-m", "90", "-o", file, url], { stdio: "inherit" });
  }
  return file;
};

const save = (id: string, audio: Stereo | Float32Array): void => {
  const target = join(ASSETS, id + ".flac");
  const draft = join(DOWNLOADS, id.replaceAll("/", "_") + ".wav");
  mkdirSync(dirname(target), { recursive: true });
  writeWav(draft, toStereo(audio), 24);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", draft, "-c:a", "flac", "-compression_level", "8", target]);
  rmSync(draft);
};

const detections = readFileSync(download(CATALOGUE, "tremor.csv"), "utf8")
  .split("\n")
  .slice(1)
  .filter((line) => line.trim() !== "")
  .map((line) => line.split(",").map((cell) => cell.trim()))
  .map((cells) => ({ latitude: Number(cells[0]), longitude: Number(cells[1]), time: Date.parse((cells[3] ?? "").replace(" ", "T") + "Z"), energy: Number(cells[4]) }))
  .filter(({ latitude, time, energy }) => latitude > 47 && latitude < 49.3 && time >= EVENT_START && time < EVENT_END && energy > 0)
  .toSorted((first, second) => first.time - second.time);
mkdirSync(join(ASSETS, "tremor"), { recursive: true });
writeFileSync(
  join(ASSETS, "tremor", "detections.json"),
  JSON.stringify(
    detections.map(({ latitude, longitude, time, energy }) => [
      Number((((time - EVENT_START) / LUNAR_DAY_MS) * 16).toFixed(3)),
      Number(latitude.toFixed(3)),
      Number(longitude.toFixed(3)),
      Math.round(energy),
    ]),
  ),
);

for (const [place, station] of Object.entries(STATIONS)) {
  const trace = readMiniseed(readFileSync(download(seismogram(station), station + ".mseed")));
  const mean = trace.samples.reduce((total, value) => total + value, 0) / trace.samples.length;
  const played = varispeed(Float32Array.from(trace.samples, (value) => value - mean), (trace.sampleRate * SPEED) / SR);
  const audible = lowpass(highpass(played, 1.2 * SPEED, 24), 14 * SPEED, 12);
  save("tremor/" + place, fade(normalize(audible, -3), 0.4, 0.4));
}

const breathing = highpass(readAudio(download(BREATHING, "breathing.ogg")), 160, 24);
for (const [name, from, to] of BREATHS) {
  const cut = { left: breathing.left.slice(Math.round(from * SR), Math.round(to * SR)), right: breathing.right.slice(Math.round(from * SR), Math.round(to * SR)) };
  save("breath/" + name, normalize(fade(cut, 0.12, 0.2), -3));
}

writeFileSync(
  join(ASSETS, "RECORDINGS.md"),
  [
    "# 記録と録音の出どころ",
    "",
    "| 置き場所 | 中身 | 取得元 | 条件 |",
    "| --- | --- | --- | --- |",
    "| tremor/detections.json | 微動の発生時刻、緯度、経度、エネルギー " + String(detections.length) + " 件 | " + CATALOGUE + " | 太平洋北西部地震観測網（PNSN）の公開目録 |",
    ...Object.entries(STATIONS).map(([place, station]) => "| tremor/" + place + ".flac | 地中の地震計 PB." + station + " の上下動を " + String(SPEED) + " 倍速にした音 | " + seismogram(station) + " | EarthScope の公開記録 |"),
    "| breath/*.flac | 眠っている人の寝息 | https://freesound.org/s/318611/ | CC0 |",
    "",
  ].join("\n"),
);
console.log(String(detections.length) + " 件の微動、地震計 " + String(Object.keys(STATIONS).length) + " か所、寝息 " + String(BREATHS.length) + " 個を書き出しました");
