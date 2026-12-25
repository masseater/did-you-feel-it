import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readMseed } from "./mseed.ts";
import { writeWav, toStereo, normalize } from "../../../../common/src/index.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cache = join(root, ".sources");
const assets = join(root, "assets");
mkdirSync(cache, { recursive: true });
mkdirSync(assets, { recursive: true });

type Origin = { url: string; member?: string; title: string; by: string; license: string; page: string };
type Asset = { name: string; origin: string; from?: number; to?: number; mono?: boolean };

const github = (repo: string, commit: string, path: string, by: string): Origin => ({
  url: "https://raw.githubusercontent.com/" + repo + "/" + commit + "/" + path.split("/").map(encodeURIComponent).join("/"),
  title: path.split("/").at(-1)!,
  by,
  license: "CC0",
  page: "https://github.com/" + repo,
});
const freesound = (id: number, preview: string, title: string, by: string): Origin => ({
  url: "https://cdn.freesound.org/previews/" + preview + "-hq.ogg",
  title,
  by,
  license: "CC0",
  page: "https://freesound.org/s/" + String(id) + "/",
});
const noaa = (file: string, title: string): Origin => ({
  url: "https://www.pmel.noaa.gov/acoustics/sounds/" + file,
  title,
  by: "NOAA PMEL Acoustics Program",
  license: "米国政府の著作物",
  page: "https://www.pmel.noaa.gov/acoustics/sounds.html",
});
const sonic = (name: string): Origin => ({
  url: "https://registry.npmjs.org/supersonic-scsynth-samples/-/supersonic-scsynth-samples-0.24.0.tgz",
  member: "package/samples/" + name + ".flac",
  title: name,
  by: "Sonic Pi",
  license: "CC0",
  page: "https://www.npmjs.com/package/supersonic-scsynth-samples",
});
const seismic = (cha: string, start: string, end: string): Origin => ({
  url:
    "https://service.earthscope.org/fdsnws/dataselect/1/query?net=2C&sta=BB09&loc=--&cha=" +
    cha + "&start=" + start + "&end=" + end,
  title: "2C.BB09." + cha + " " + start,
  by: "Geophysical Study of Ice Stream Stick-slip dynamics（EarthScope）",
  license: "公開データ",
  page: "https://www.fdsn.org/networks/detail/2C_2010/",
});

const BRD = ["sfzinstruments/karoryfer.big-rusty-drums", "f07ce00df34a46b6b08375be56fe116cf15782bc", "Karoryfer Samples"] as const;
const UNR = ["sfzinstruments/karoryfer.unruly-drums", "9bf75c2a1392f190cd1c264645653629f0b3a097", "Karoryfer Samples"] as const;
const FRA = ["sfzinstruments/karoryfer.frankensnare", "9151c2d79fcbb73c65d63f78918d4ba7abc91a81", "Karoryfer Samples"] as const;
const VIR = ["sfzinstruments/virtuosity_drums", "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc", "Versilian Studios"] as const;
const VCS = ["sgossner/VCSL", "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e", "Versilian Studios"] as const;
const kit = ([repo, commit, by]: readonly [string, string, string], path: string): Origin => github(repo, commit, path, by);

const origins: Record<string, Origin> = {
  kickBeater: kit(BRD, "Samples/kick_24/kick/kick/k_vl14_rr1.flac"),
  kickRoom: kit(BRD, "Samples/kick_24/kick/sn/k_vl14_rr1.flac"),
  kickDirty: kit(UNR, "Samples/k20/out/rr1/kick_dirtiest_vl8_rr1.flac"),
  kickTek: sonic("bd_tek"),
  snareBody: kit(VIR, "Samples/mid/snare/mid_snare_center_vl36.flac"),
  snareCrack: kit(FRA, "Samples/14a_rimshot/top/sr_vl3_rr1.flac"),
  snareWire: kit(FRA, "Samples/14a_rimshot/btm/sr_vl3_rr1.flac"),
  snareRim: kit(BRD, "Samples/snare_14/rimshot/top/sn_rims_vl6_rr1.flac"),
  snareHard: sonic("drum_snare_hard"),
  snareZome: sonic("sn_zome"),
  ghostA: kit(FRA, "Samples/14p_muted/top/sm_vl4_rr1.flac"),
  ghostB: kit(FRA, "Samples/14p_muted/top/sm_vl5_rr1.flac"),
  hatTight: kit(BRD, "Samples/hihat_14/cl_s/cl/ht_cl_s_vl4_rr1.flac"),
  hatOpen: kit(BRD, "Samples/hihat_14/ho/cl/ht_ho_vl4_rr1.flac"),
  rideBow: kit(UNR, "Samples/r20/cl/rr1/ride_bow_vl6_rr1.flac"),
  crash: kit(BRD, "Samples/crash_17/cr/oh/cr_vl5_rr1.flac"),
  china: kit(BRD, "Samples/china_18/cn/oh/cn_vl5_rr1.flac"),
  amen: sonic("loop_amen_full"),
  bookshelf: freesound(454559, "454/454559_1485007", "TappingOnIronBookshelf", "lohmann333"),
  pole: freesound(188206, "188/188206_1480854", "Metal pole, dropping, set down, metal ring", "SpliceSound"),
  scrap: freesound(587443, "587/587443_5487341", "Scrap metal dropping / crashing", "SamsterBirdies"),
  cutlery: freesound(565726, "565/565726_1971023", "Cutlery Fork Knife Spoon Metal Dropped On Floor Pack", "ralph.whitehead"),
  toolsConcrete: freesound(238650, "238/238650_373888", "metal_tools_on_concrete", "Manwe"),
  toolbox: freesound(532137, "532/532137_367313", "toolbox", "j1987"),
  dishes: freesound(329555, "329/329555_1442200", "cups dishes shelf kitchen close rattling shaking", "LudwigMueller"),
  creakLong: freesound(878048, "878/878048_14225658", "Long Metal creaking", "AyaDrevis"),
  creakSlow: freesound(172411, "172/172411_2915633", "Creaking Metal - Slow", "EagleStealthTeam"),
  brakeC: kit(VCS, "Idiophones/Struck Idiophones/Brake Drum/BrakeDrum2_Hammer3_v3_rr1_Mid.wav"),
  brakeSusp: kit(VCS, "Idiophones/Struck Idiophones/Brake Drum/BrakeDrum1_Susp_v3_rr1_Mid.wav"),
  brakeBowA: kit(VCS, "Idiophones/Struck Idiophones/Brake Drum/BrakeDrum1_Bowed_rr2_Mid.wav"),
  anvilA: kit(VCS, "Idiophones/Struck Idiophones/Anvil/Anvil_Hit1_v3_rr1_Mid.wav"),
  anvilB: kit(VCS, "Idiophones/Struck Idiophones/Anvil/Anvil_Hit2_v3_rr1_Mid.wav"),
  lake: freesound(737896, "737/737896_13973196", "Ice - Lake fractures", "Vrymaa"),
  lakeStone: freesound(426852, "426/426852_6382291", "Stone on frozen lake", "hellonyou"),
  iceberg: noaa("HarmonicTremor2006_215_09_20UsedOnBloopWebsite.wav", "Iceberg harmonic tremor 2006"),
  train: noaa("train.wav", "Train 1997"),
  slip1: seismic("HHE", "2010-12-18T13:05:00", "2010-12-18T13:40:00"),
  slip2: seismic("HHE", "2010-12-18T22:45:00", "2010-12-18T23:20:00"),
};

const list: Asset[] = [
  ...Object.keys(origins)
    .filter((name) => !["bookshelf", "pole", "scrap", "cutlery", "toolsConcrete", "toolbox", "dishes", "lake", "lakeStone", "slip1", "slip2"].includes(name))
    .map((name): Asset => ({ name, origin: name })),
  { name: "shelf1", origin: "bookshelf", from: 0.1, to: 6.3 },
  { name: "shelf2", origin: "bookshelf", from: 6.4, to: 11.4 },
  { name: "shelf3", origin: "bookshelf", from: 11.44, to: 16.3 },
  { name: "shelf4", origin: "bookshelf", from: 16.34, to: 21.3 },
  { name: "shelf5", origin: "bookshelf", from: 21.35, to: 25.3 },
  { name: "shelf6", origin: "bookshelf", from: 26.35, to: 29.6 },
  { name: "pole1", origin: "pole", from: 29.03, to: 31.5 },
  { name: "pole2", origin: "pole", from: 13.04, to: 15.5 },
  { name: "tink", origin: "pole", from: 21.6, to: 22.8 },
  { name: "scrap2", origin: "scrap", from: 3.32, to: 4.7 },
  { name: "scrap3", origin: "scrap", from: 4.76, to: 5.5 },
  { name: "tick1", origin: "cutlery", from: 6.78, to: 6.98 },
  { name: "tick2", origin: "cutlery", from: 27.33, to: 27.5 },
  { name: "tick3", origin: "toolsConcrete", from: 0.335, to: 0.55 },
  { name: "tick4", origin: "toolsConcrete", from: 10.925, to: 11.2 },
  { name: "tick5", origin: "toolbox", from: 22.64, to: 22.95 },
  { name: "tick6", origin: "cutlery", from: 20.355, to: 20.6 },
  { name: "dishes", origin: "dishes" },
  { name: "ping1", origin: "lake", from: 7.03, to: 7.75 },
  { name: "ping2", origin: "lake", from: 8.02, to: 9.1 },
  { name: "ping3", origin: "lake", from: 9.18, to: 10.6 },
  { name: "ping4", origin: "lake", from: 18.98, to: 19.5 },
  { name: "ping5", origin: "lake", from: 16.95, to: 17.35 },
  { name: "pingSwarm", origin: "lake", from: 13.5, to: 19.6 },
  { name: "pingFar", origin: "lake", from: 22.9, to: 26.4 },
  { name: "iceKnock2", origin: "lakeStone", from: 16.77, to: 17.1 },
];

const fetchOrigin = async (name: string): Promise<string> => {
  const origin = origins[name]!;
  const extension = origin.member === undefined ? (/\.(\w+)$/.exec(new URL(origin.url).pathname)?.[1] ?? "mseed") : "flac";
  const file = join(cache, name + "." + (origin.url.includes("dataselect") ? "mseed" : extension));
  if (existsSync(file)) return file;
  const bundle = join(cache, "sonic.tgz");
  const target = origin.member === undefined ? file : bundle;
  if (!existsSync(target)) {
    const response = await fetch(origin.url);
    if (!response.ok) throw new Error(String(response.status) + " " + origin.url);
    writeFileSync(target, new Uint8Array(await response.arrayBuffer()));
  }
  if (origin.member !== undefined) writeFileSync(file, execFileSync("tar", ["xzOf", bundle, origin.member], { maxBuffer: 1 << 28 }));
  return file;
};

const names = Object.keys(origins);
const queue = names.slice();
await fetchOrigin("kickTek");
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) await fetchOrigin(name);
  }),
);

for (const asset of list) {
  const source = await fetchOrigin(asset.origin);
  const cut = asset.from === undefined ? [] : ["-ss", String(asset.from), "-to", String(asset.to)];
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", source, ...cut, "-c:a", "flac", "-sample_fmt", "s32", "-ar", "48000", join(assets, asset.name + ".flac")]);
}

for (const name of ["slip1", "slip2"]) {
  const traces = readMseed(await fetchOrigin(name));
  const rate = traces[0]!.rate;
  const start = Date.parse(name === "slip1" ? "2010-12-18T13:09:18Z" : "2010-12-18T22:49:12Z") / 1000 - 60;
  const total = 29 * 60 * rate;
  const raw = new Float32Array(total);
  for (const trace of traces) {
    const offset = Math.round((trace.startSec - start) * rate);
    for (let index = 0; index < trace.data.length; index += 1) if (offset + index >= 0 && offset + index < total) raw[offset + index] = trace.data[index]!;
  }
  let mean = 0;
  for (const value of raw) mean += value / total;
  writeWav(join(cache, name + ".wav"), normalize(toStereo(raw.map((value) => value - mean)), -1), 24);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(cache, name + ".wav"), "-ac", "1", "-c:a", "flac", "-sample_fmt", "s32", join(assets, "record-" + name + ".flac")]);
}

const used = new Set([...list.map((asset) => asset.origin), "slip1", "slip2"]);
const rows = names
  .filter((name) => used.has(name))
  .map((name) => {
    const origin = origins[name]!;
    const parts = list.filter((asset) => asset.origin === name).map((asset) => asset.name);
    return "| " + (parts.length > 0 ? parts : ["record-" + name]).join("、") + " | [" + origin.title + "](" + origin.page + ") | " + origin.by + " | " + origin.license + " |";
  });
writeFileSync(
  join(assets, "SOURCES.md"),
  ["# 素材の出どころ", "", "`node src/tools/assets.ts` で全部を取り直して切り出せる。", "", "| ファイル | 元の録音 | 作者 | ライセンス |", "| --- | --- | --- | --- |", ...rows, ""].join("\n"),
);
console.log(String(list.length + 2) + " 個の素材を " + assets + " に置いた");
