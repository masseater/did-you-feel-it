import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const raw = join(root, "raw");
const assets = join(root, "assets");
const seismic = fileURLToPath(new URL("../../../../common/seismic/", import.meta.url));

const REPOSITORIES = [
  { name: "karoryfer.unruly-drums", owner: "sfzinstruments", commit: "9bf75c2a1392f190cd1c264645653629f0b3a097", paths: ["/Samples/k20/in/", "/Samples/k20/oh/"] },
  {
    name: "virtuosity_drums",
    owner: "sfzinstruments",
    commit: "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc",
    paths: [
      ...["kickmic/kick", "room/kick", "snaremic/snare", "oh/snare", "room/snare", "snaremic/hh", "oh/hh", "oh/ride", "oh/crash", "perc/close/claves", "perc/close/cabasa", "perc/close/shaker"].map((path) => "/Samples/" + path + "/"),
      ...["mid", "oh", "room"].flatMap((mic) => ["/Samples/" + mic + "/ltom/", "/Samples/" + mic + "/htom/"]),
    ],
  },
  { name: "WilkinsonAudio.NakedDrums", owner: "sfzinstruments", commit: "407732a548606ac715ad8f3fbac63d9f4df77c0d", paths: ["/Wilkinson Audio/Naked Drums/Samples/*_Black_D2_50_*"] },
  { name: "Karoryfer.TheHatWithThePhat", owner: "sfzinstruments", commit: "afa76f2c9c88e2e27d72a0c2216b1eae3c47b835", paths: ["/Samples/closed/*_bow_*"] },
  { name: "karoryfer.swirly-drums", owner: "sfzinstruments", commit: "c40dafe0011cb2e54c0c220ff0fa308a11fc60f5", paths: ["/Samples/djembe/", "/Samples/darbouka/"] },
  { name: "karoryfer.gogodze-phu-vol-i", owner: "sfzinstruments", commit: "7452f62060cd3a468c78bc361d96a4dfb30879c9", paths: ["/Samples/bobobo/"] },
  { name: "body_percussion", owner: "sfzinstruments", commit: "4ac9d8966679c648b62fa10a188179e186b97f24", paths: ["/Samples/body/"] },
  { name: "dsmolken.double-bass", owner: "sfzinstruments", commit: "c2985eb647109d2a8f30a70071e3e163339d7396", paths: ["/pizz/", "/arco/"] },
  {
    name: "VCSL",
    owner: "sgossner",
    commit: "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e",
    paths: ["/Idiophones/Struck Idiophones/Claves/", "/Idiophones/Struck Idiophones/Woodblock/", "/Idiophones/Struck Idiophones/Slapstick/", "/Chordophones/Zithers/Dan Tranh/Normal/"],
  },
] as const;

const VOCALSET = { url: "https://zenodo.org/api/records/1442513/files/VocalSet11.zip/content", md5: "0c09396242f946e7111ad7d8fc649b81" };

const STATIONS = [
  { net: "II", sta: "ABPO", loc: "00", start: "2018-11-11T09:29:30", end: "2018-11-11T10:20:00" },
  { net: "GE", sta: "VOI", loc: "", start: "2018-11-11T09:31:00", end: "2018-11-11T10:20:00", center: "geofon" },
  { net: "II", sta: "MSEY", loc: "00", start: "2018-11-11T09:32:00", end: "2018-11-11T10:20:00" },
  { net: "IU", sta: "KMBO", loc: "00", start: "2018-11-11T09:33:00", end: "2018-11-11T10:20:00" },
  { net: "IU", sta: "LSZ", loc: "00", start: "2018-11-11T09:36:00", end: "2018-11-11T10:25:00" },
  { net: "II", sta: "MBAR", loc: "00", start: "2018-11-11T09:37:00", end: "2018-11-11T10:27:00" },
  { net: "IU", sta: "FURI", loc: "00", start: "2018-11-11T09:40:00", end: "2018-11-11T10:30:00" },
  { net: "IU", sta: "SNZO", loc: "00", start: "2018-11-11T10:23:00", end: "2018-11-11T11:20:00" },
];

const run = (command: string, args: readonly string[], cwd = root): void => {
  execFileSync(command, args, { cwd, stdio: "inherit" });
};

const repository = ({ name, owner, commit, paths }: (typeof REPOSITORIES)[number]): void => {
  const folder = join(raw, "gh", name);
  if (existsSync(join(folder, ".done"))) return;
  mkdirSync(folder, { recursive: true });
  const git = (...args: string[]): void => run("git", args, folder);
  git("init", "-q");
  git("config", "remote.origin.url", "https://github.com/" + owner + "/" + name);
  git("config", "remote.origin.promisor", "true");
  git("config", "remote.origin.partialclonefilter", "blob:none");
  git("sparse-checkout", "set", "--no-cone", ...paths);
  git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit);
  git("checkout", "-q", "FETCH_HEAD");
  createWriteStream(join(folder, ".done")).end();
};

const vocalset = async (): Promise<void> => {
  const folder = join(raw, "vocalset");
  if (existsSync(join(folder, "x/FULL"))) return;
  mkdirSync(folder, { recursive: true });
  const zip = join(folder, "VocalSet11.zip");
  if (!existsSync(zip)) {
    const response = await fetch(VOCALSET.url);
    if (!response.ok || response.body === null) throw new Error(String(response.status) + " " + VOCALSET.url);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(zip + ".part"));
    renameSync(zip + ".part", zip);
  }
  const hash = createHash("md5");
  await pipeline(createReadStream(zip), hash);
  const found = hash.digest("hex");
  if (found !== VOCALSET.md5) throw new Error("VocalSet の中身が違います: " + found);
  run("unzip", ["-q", "-o", zip, "FULL/female*", "-d", join(folder, "x")]);
};

mkdirSync(join(assets, "waves"), { recursive: true });
for (const item of REPOSITORIES) repository(item);
await vocalset();

const prepare = (file: string, ...args: string[]): void => run(process.execPath, [join(import.meta.dirname, file), ...args]);
prepare("drums.ts", raw, assets);
prepare("strings.ts", raw, assets);
prepare("voices.ts", raw, join(raw, "sung.json"));
prepare("women.ts", raw, join(raw, "sung.json"), assets);

if (!existsSync(join(seismic, "node_modules"))) run("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], seismic);
for (const { net, sta, loc, start, end, center } of STATIONS) {
  run(process.execPath, [
    join(seismic, "fetch.ts"),
    ...["--center", center ?? "earthscope", "--net", net, "--sta", sta, "--loc", loc, "--start", start, "--end", end],
    ...["--note", "Bb1", "--period", "15.64", "--out", join(assets, "waves", sta.toLowerCase() + ".wav")],
  ]);
}
