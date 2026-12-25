import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type Asset = { file: string; url: string; sec?: number };
type Place = (path: string) => string;

const github = (repository: string, commit: string): Place => (path) =>
  ["https://raw.githubusercontent.com", repository, commit, ...path.split("/").map(encodeURIComponent)].join("/");

const SONIC_PI: Place = (name) => "https://cdn.jsdelivr.net/npm/supersonic-scsynth-samples@0.107.1/samples/" + name + ".flac";
const UNRULY = github("sfzinstruments/karoryfer.unruly-drums", "9bf75c2a1392f190cd1c264645653629f0b3a097");
const RUSTY = github("sfzinstruments/karoryfer.big-rusty-drums", "f07ce00df34a46b6b08375be56fe116cf15782bc");
const VIRTUOSITY = github("sfzinstruments/virtuosity_drums", "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc");
const VCSL = github("sgossner/VCSL", "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e");
const ORCHESTRA = github("sgossner/VSCO-2-CE", "440300901dfe9275fd84e0b7763af1f8443ae62e");
const MOODIST = github("remvze/moodist", "11c0be2200116a3635880d600fd6953899cc51a3");

const PITCHES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const numberOf = (name: string): number => (Number(name.at(-1)) + 2) * 12 + PITCHES.indexOf(name.slice(0, -1));

const tuned = (names: string, prefix: string, sec: number, url: (name: string) => string): Asset[] =>
  names.split(" ").map((name) => ({ file: prefix + String(numberOf(name)), url: url(name), sec }));
const taken = (takes: readonly number[], make: (take: number) => Asset): Asset[] => takes.map(make);

const HAND_CHIMES = "C3 D3 E3 F#3 G#3 A#3 C4 D4 E4 F#4 G#4 A4 C5 D5 E5 F#5 G#5 A#5 C6";
const VIBES = "F2 A2 C3 E3 G3 B3 D4 F4 A4 C5 E5";
const BOWED_VIBES = "A2 E3 G3 D4 A4 E5";
const TROMBONES = "F1 A#1 D2 F2 C3 D#3 F3";
const VIOLINS = "G2 A2 B2 D3 F#3 A3 C4 E4 G4 B4 D5";
const VIOLAS = "C2 D2 E2 G2 B2 D3 F3 A3 C4 E4 G4 B4 D5";
const SHORT_VIOLINS = "D3 F#3 A3 C4 E4 G4";
const SHORT_VIOLAS = "E2 G2 B2 D3 F3";
const HORNS = [
  { names: "C1", layer: 3, sec: 3.9 },
  { names: "D#1 G1 A#1 F2 A2", layer: 3, sec: 4.5 },
  { names: "D2 C3", layer: 4, sec: 4.5 },
  { names: "D4 F4", layer: 1, sec: 4.5 },
] as const;

const ASSETS: readonly Asset[] = [
  { file: "breaks/amen", url: SONIC_PI("loop_amen_full") },
  { file: "drums/kick_heavy", url: SONIC_PI("drum_heavy_kick") },
  ...["bd_boom", "misc_cineboom", "perc_door"].map((name): Asset => ({ file: "air/" + name, url: SONIC_PI(name) })),
  ...["in", "out"].flatMap((side) =>
    [7, 8].flatMap((level) =>
      taken([1, 2], (take) => ({
        file: "drums/kick_" + side + "_" + String(level) + "_" + String(take),
        url: UNRULY("Samples/k20/" + side + "/rr" + String(take) + "/kick_clean_vl" + String(level) + "_rr" + String(take) + ".flac"),
      })),
    ),
  ),
  ...["top", "btm", "ohl"].flatMap((side) =>
    taken([1, 2, 3, 4], (take) => ({
      file: "drums/snare_" + side + "_" + String(take),
      url: UNRULY("Samples/s13/" + side + "/rr" + String(take) + "/s13_center_vl9_rr" + String(take) + ".flac"),
    })),
  ),
  ...taken([1, 2, 3, 4], (take) => ({ file: "drums/crack_top_" + String(take), url: RUSTY("Samples/snare_14/center/top/sn_center_vl9_rr" + String(take) + ".flac") })),
  ...[8, 12, 16].map((level): Asset => ({ file: "drums/ghost_" + String(level), url: VIRTUOSITY("Samples/lofi/snare/lofi_snare_center_vl" + String(level) + ".flac") })),
  ...[
    ["hat_half", "hh/oh_hh_half"],
    ["ride", "ride/oh_ride_ride"],
    ["crash", "crash/oh_crash_crash"],
  ].flatMap(([name, path]) =>
    taken([1, 2, 3, 4], (take) => ({ file: "drums/" + name! + "_" + String(take), url: VIRTUOSITY("Samples/oh/" + path! + "_vl3_rr" + String(take) + ".flac") })),
  ),
  { file: "drums/cymbal_stick", url: VCSL("Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_hit_stick_f1.wav"), sec: 4 },
  ...taken([1, 2], (take) => ({ file: "perc/shaker_up_" + String(take), url: VCSL("Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_Up_rr" + String(take) + ".wav") })),
  { file: "perc/slit_high_3", url: VCSL("Idiophones/Struck Idiophones/Slit Drum/LogDrumHi_MedM_v3_rr1_Sum.wav") },
  { file: "perc/slit_low_3", url: VCSL("Idiophones/Struck Idiophones/Slit Drum/LogDrumLo_MedM_v3_rr1_Sum.wav") },
  ...tuned(HAND_CHIMES, "chimes/hand_", 4, (name) => VCSL("Idiophones/Struck Idiophones/Hand Chimes/sus_" + name + "_r01_main.wav")),
  ...tuned(VIBES, "chimes/vibes_", 4, (name) => VCSL("Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_" + name + "_v2_rr1_Main.wav")),
  ...tuned(BOWED_VIBES, "chimes/bowed_", 10, (name) => VCSL("Idiophones/Struck Idiophones/Vibraphone/Bowed/Vibes_bowed_" + name + "_rr1_Main.wav")),
  ...["asc1", "desc1"].map((name): Asset => ({ file: "chimes/tree_" + name, url: VCSL("Idiophones/Struck Idiophones/Mark Trees/Legacy/windchimes_" + name + ".wav") })),
  { file: "chimes/gong_fff", url: VCSL("Idiophones/Struck Idiophones/Gong 1/gong_fff.wav"), sec: 14 },
  ...HORNS.flatMap(({ names, layer, sec }) => tuned(names, "horn/horn_", sec, (name) => ORCHESTRA("Brass/F Horn/sus/MOHorn_sus_" + name + "_v" + String(layer) + "_1.wav"))),
  ...tuned(TROMBONES, "horn/trombone_", 3.5, (name) => ORCHESTRA("Brass/Tenor Trombone/sus/tenortbn_sus_" + name + "_v3_1.wav")),
  ...tuned(VIOLINS, "strings/violins_", 5.5, (name) => ORCHESTRA("Strings/Violin Section/susVib/VlnEns_susVib_" + name + "_v2.wav")),
  ...tuned(VIOLAS, "strings/violas_", 5.5, (name) => ORCHESTRA("Strings/Viola Section/susvib/ViolaEns_susvib_" + name + "_v2_1.wav")),
  ...[1, 2].flatMap((take) =>
    [
      ...tuned(SHORT_VIOLINS, "bows/violins_", 1.1, (name) => ORCHESTRA("Strings/Violin Section/Spic/VlnEns_Spic_" + name + "_v2_rr" + String(take) + ".wav")),
      ...tuned(SHORT_VIOLAS, "bows/violas_", 1.1, (name) => ORCHESTRA("Strings/Viola Section/spic/Violas_spic_" + name + "_v2_rr" + String(take) + ".wav")),
    ].map((asset): Asset => ({ ...asset, file: asset.file + "_" + String(take) })),
  ),
  ...["animals/crickets", "nature/wind", "nature/waves", "things/wind-chimes"].map(
    (path): Asset => ({ file: "air/" + path.split("/")[1]!, url: MOODIST("public/sounds/" + path + ".mp3"), sec: 40 }),
  ),
];

const FADE_SEC = 0.3;

const FOLDER = fileURLToPath(new URL("../assets/", import.meta.url));
const wanted = ASSETS.map((asset) => ({ ...asset, path: join(FOLDER, asset.file + ".flac") })).filter(({ path }) => !existsSync(path));

const gather = async ({ url, path, sec }: (typeof wanted)[number]): Promise<void> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(String(response.status) + " " + url);
  mkdirSync(dirname(path), { recursive: true });
  const source = path + ".source";
  const made = path + ".part";
  writeFileSync(source, new Uint8Array(await response.arrayBuffer()));
  const cut = sec === undefined ? [] : ["-t", String(sec), "-af", "afade=t=out:st=" + String(sec - FADE_SEC) + ":d=" + String(FADE_SEC)];
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", source, ...cut, "-map_metadata", "-1", "-c:a", "flac", "-f", "flac", made]);
  renameSync(made, path);
  rmSync(source);
};

const queue = [...wanted];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let asset = queue.shift(); asset !== undefined; asset = queue.shift()) await gather(asset);
  }),
);
console.log(String(wanted.length) + " 個を取り寄せた。もとからある " + String(ASSETS.length - wanted.length) + " 個");
