import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import SevenZip from "7z-wasm";
import { fade, lengthOf, mapStereo, normalize, readAudio, SR, trimStart, writeWav, type Stereo } from "../../../common/src/index.ts";
import { ASSETS, COMMON, download, SOURCES } from "./source.ts";

const PACKS = join(COMMON, "samples/packs");
const DRUMKIT = "https://cdn.mos.musicradar.com/audio/samples/musicradar-essential-drumkit-samples.zip";
const BIGSOUNDBANK = "https://bigsoundbank.com/UPLOAD/";
const PIANO = "UprightPianoKW-SFZ+FLAC-20220221";
const FREEPATS = "https://freepats.zenvoid.org/Piano/UprightPianoKW/" + PIANO + ".7z";

type Pick = { from: string; to: string; maxSec?: number; keepLevel?: boolean };

const drums: Pick[] = [
  ...[3, 5, 6, 7, 8].flatMap((index) => [
    { from: "CYCdh_K1close_Kick-0" + String(index) + ".wav", to: "kit/kick-close-" + String(index), maxSec: 0.6, keepLevel: true },
    { from: "CYCdh_K2room_Kick-0" + String(index) + ".wav", to: "kit/kick-room-" + String(index), maxSec: 0.9, keepLevel: true },
  ]),
  ...[1, 2, 3, 4, 5].flatMap((index) => [
    { from: "CYCdh_K1close_Snr-0" + String(index) + ".wav", to: "kit/snare-close-" + String(index), maxSec: 0.6, keepLevel: true },
    { from: "CYCdh_K2room_Snr-0" + String(index) + ".wav", to: "kit/snare-room-" + String(index), maxSec: 0.9, keepLevel: true },
  ]),
  ...[1, 3, 5].map((index) => ({ from: "CYCdh_K1close_SdSt-0" + String(index) + ".wav", to: "kit/side-close-" + String(index), maxSec: 0.5 })),
  { from: "CYCdh_K2room_SdSt-03.wav", to: "kit/side-room-3", maxSec: 0.7 },
  ...[1, 2, 3, 4, 5, 6].map((index) => ({ from: "CYCdh_K1close_ClHat-0" + String(index) + ".wav", to: "kit/hat-" + String(index), maxSec: 0.3 })),
  ...[2, 4, 6].map((index) => ({ from: "CYCdh_K1close_OpHat-0" + String(index) + ".wav", to: "kit/hat-open-" + String(index), maxSec: 0.8 })),
  { from: "CYCdh_Kurz08-Clap.wav", to: "clap/1", maxSec: 0.4 },
  { from: "CYCdh_ElecK05-Clap02.wav", to: "clap/2", maxSec: 0.4 },
];

const essentials: Pick[] = [
  { from: "Jump Up Kick 02.wav", to: "drop/kick" },
  { from: "D_B Kick 10.wav", to: "drop/kick-punch" },
  { from: "Drum Machine Kick 04.wav", to: "drop/kick-sub" },
  { from: "D_B Snare 01.wav", to: "drop/snare-body" },
  { from: "D_B Snare 12.wav", to: "drop/snare-crack" },
  { from: "Jungle Snare 12.wav", to: "drop/snare-snap" },
  { from: "D_B Hat 02.wav", to: "drop/hat-1" },
  { from: "D_B Hat 03.wav", to: "drop/hat-2" },
  { from: "D_B Hat 01.wav", to: "drop/hat-open", maxSec: 0.5 },
  { from: "D_B Cymbal 15.wav", to: "drop/crash-1" },
];

const beats: Pick[] = [
  { from: "DnBk1DHitA-Kick01.wav", to: "drop/kick-click", maxSec: 0.3 },
  { from: "DnBk1DHitA-Snare02.wav", to: "drop/snare-full", maxSec: 0.5 },
  { from: "DnBk1DHitA-Ride01.wav", to: "drop/ride-1", maxSec: 1.2 },
  { from: "DnBk1DHitA-Ride03.wav", to: "drop/ride-2", maxSec: 1.2 },
  { from: "DnBk1BeatA170-01a.wav", to: "loop/a1", keepLevel: true },
  { from: "DnBk1BeatA170-01b.wav", to: "loop/a2", keepLevel: true },
  { from: "DnBk1BeatC170-01a.wav", to: "loop/c1", keepLevel: true },
  { from: "DnBk1BeatC170-04a.wav", to: "loop/c4", keepLevel: true },
  { from: "DnBk1BeatF170-01a.wav", to: "loop/f1", keepLevel: true },
  { from: "DnBk1BeatF170-02a.wav", to: "loop/f2", keepLevel: true },
];

const drumkit: Pick[] = [
  { from: "Foley Draw Snare.wav", to: "drop/snare-drawer" },
  { from: "Dusty Cymbal 01.wav", to: "drop/crash-2" },
  { from: "D&B Drop FX 01.wav", to: "drop/impact" },
  { from: "Dusty Clap.wav", to: "clap/3", maxSec: 0.4 },
  { from: "Urban Clap 01.wav", to: "clap/4", maxSec: 0.4 },
  { from: "Chart Clap 01.wav", to: "clap/5", maxSec: 0.4 },
  { from: "Main Room Clap 02.wav", to: "clap/6", maxSec: 0.4 },
];

const household: Pick[] = [
  { from: "Tea Spoons.wav", to: "home/tea-spoons" },
  { from: "Spoons.wav", to: "home/spoons" },
  { from: "Mug 02.wav", to: "home/mug-2" },
  { from: "Mug 03.wav", to: "home/mug-3" },
  { from: "Glass Vase.wav", to: "home/glass-vase" },
  { from: "Steel Bowl.wav", to: "home/steel-bowl" },
  { from: "Thumbed Bottle.wav", to: "home/bottle" },
  { from: "Pan Clank 01.wav", to: "home/pan-1", maxSec: 0.7 },
  { from: "Pan Clank 03.wav", to: "home/pan-3", maxSec: 0.7 },
  { from: "Frying Pan 02.wav", to: "home/frying-2", maxSec: 0.7 },
  { from: "Door 03.wav", to: "home/door", maxSec: 1.2 },
  { from: "Household Shaker 02.wav", to: "home/shaker-1" },
  { from: "Household Shaker 04.wav", to: "home/shaker-2" },
  { from: "Household Shaker 12.wav", to: "home/shaker-3" },
  { from: "Cupboard Door.wav", to: "home/cupboard" },
  { from: "Fridge Door.wav", to: "home/fridge-door" },
  { from: "Draw 01.wav", to: "home/drawer" },
];

const field: ReadonlyArray<readonly [file: string, to: string]> = [
  ["flac/3030.flac", "field/crossing"],
  ["mp3/0094.mp3", "field/corridor"],
  ["flac/3032.flac", "field/gates"],
  ["flac/2723.flac", "field/train"],
  ["mp3/0080.mp3", "field/window-closed"],
  ["mp3/0081.mp3", "field/window-open"],
  ["mp3/0039.mp3", "field/window"],
  ["flac/2457.flac", "field/garden"],
  ["flac/3212.flac", "field/stairs-shoes"],
  ["mp3/0181.mp3", "field/stairs-barefoot"],
  ["flac/1318.flac", "field/steps-concrete"],
  ["mp3/0007.mp3", "field/clock"],
  ["mp3/0034.mp3", "field/fridge"],
  ["flac/1351.flac", "field/kettle-whistle"],
];

const KEYS = ["C", "Ds", "Fs", "A"].flatMap((letter) => [1, 2, 3, 4, 5, 6].flatMap((octave) => ["H", "L"].map((level) => letter + String(octave) + "v" + level))).filter((name) => name !== "A2vH" && name !== "C4vH");

const under = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? under(join(folder, entry.name)) : [join(folder, entry.name)]));

const target = (to: string): string => join(ASSETS, to + ".wav");

const cutFrom = (open: () => string, picks: readonly Pick[]): void => {
  const missing = picks.filter(({ to }) => !existsSync(target(to)));
  if (missing.length === 0) return;
  const found = new Map(under(open()).map((path) => [path.split("/").at(-1)!, path]));
  for (const { from, to, maxSec, keepLevel } of missing) {
    const source = found.get(from);
    if (source === undefined) throw new Error("素材がありません: " + from);
    const whole = readAudio(source);
    const trimmed = to.startsWith("loop/") ? whole : trimStart(whole, -34, 0.3);
    const limit = Math.min(lengthOf(trimmed), Math.round((maxSec ?? 9) * SR));
    const cut: Stereo = fade(mapStereo(trimmed, (channel) => channel.slice(0, limit)), 0, Math.min(0.03, limit / SR / 4));
    mkdirSync(dirname(target(to)), { recursive: true });
    writeWav(target(to), keepLevel === true ? cut : normalize(cut, -1));
  }
};

const shared = (name: string) => (): string => {
  execFileSync("node", [join(COMMON, "samples/fetch.ts"), name], { stdio: "inherit" });
  return join(PACKS, name);
};

const unzipped = (): string => {
  const folder = join(SOURCES, "essential-drumkit");
  if (!existsSync(folder)) execFileSync("unzip", ["-qo", download(DRUMKIT, folder + ".zip"), "-d", folder]);
  return folder;
};

cutFrom(shared("drums"), drums);
cutFrom(shared("dnb-essentials"), essentials);
cutFrom(shared("dnb170"), beats);
cutFrom(unzipped, drumkit);
cutFrom(shared("household"), household);

for (const [file, to] of field) download(BIGSOUNDBANK + file, join(ASSETS, to + extname(file)));

const keys = KEYS.filter((name) => !existsSync(join(ASSETS, "piano", name + ".flac")));
if (keys.length > 0) {
  const samples = join(SOURCES, PIANO, "samples");
  if (!existsSync(samples)) {
    download(FREEPATS, join(SOURCES, "piano.7z"));
    const sevenZip = await SevenZip({ print: () => undefined });
    sevenZip.FS.mkdir("/source");
    sevenZip.FS.mount(sevenZip.NODEFS, { root: SOURCES }, "/source");
    sevenZip.FS.chdir("/source");
    sevenZip.callMain(["x", "-y", "piano.7z"]);
  }
  mkdirSync(join(ASSETS, "piano"), { recursive: true });
  for (const name of keys) copyFileSync(join(samples, name.replace("s", "#") + ".flac"), join(ASSETS, "piano", name + ".flac"));
}

writeFileSync(
  join(ASSETS, "sources.json"),
  JSON.stringify(
    {
      musicradar: {
        page: "https://www.musicradar.com/news/tech/free-music-samples-royalty-free-loops-hits-and-multis-to-download",
        license: "曲の中で使うのは自由。素材のままの再配布はできない",
        files: Object.fromEntries([...drums, ...essentials, ...beats, ...drumkit, ...household].map(({ from, to }) => [to, from])),
      },
      bigsoundbank: {
        page: "https://bigsoundbank.com/licenses.html",
        license: "CC0 1.0",
        files: Object.fromEntries(field.map(([file, to]) => [to, BIGSOUNDBANK + file])),
      },
      freepats: {
        page: "https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html",
        license: "CC0 1.0",
        files: { piano: FREEPATS },
      },
    },
    null,
    2,
  ),
);
console.log("録音と楽器の素材がそろった");
