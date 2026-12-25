import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));

type Source = { folder: string; author: string; license: string; url: string; files: ReadonlyArray<readonly [local: string, remote: string]> };

const raw = (repository: string, commit: string): string => "https://raw.githubusercontent.com/" + repository + "/" + commit + "/";
const many = <T, U>(items: readonly T[], make: (item: T) => readonly U[]): U[] => items.flatMap(make);

const ORGAN_NAMES = ["C", "D#", "F#", "A"].flatMap((name) => [1, 2, 3, 4, 5, 6].map((octave) => name + String(octave)));
const present = (name: string, limit: string): boolean => {
  const order = (value: string): number => Number(value.at(-1)) * 12 + ["C", "D#", "F#", "A"].indexOf(value.slice(0, -1)) * 3;
  return order(name) <= order(limit);
};

export const SOURCES: readonly Source[] = [
  {
    folder: "organ",
    author: "Simon Dalzell（録音）、Ivy Audio、Versilian Studios（配布）",
    license: "CC0",
    url: raw("sgossner/VCSL", "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"),
    files: [
      ...ORGAN_NAMES.filter((name) => present(name, "C6")).map((name) => ["principal_" + name + ".flac", "Aerophones/Edge-blown Aerophones/Pipe Organ/Loud/Rode_Man3Open_" + name + ".wav"] as const),
      ...ORGAN_NAMES.filter((name) => present(name, "C6")).map((name) => ["flute_" + name + ".flac", "Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet/NT5_Man3Quiet_" + name + "_rr1.wav"] as const),
      ...ORGAN_NAMES.filter((name) => present(name, "F#3")).map((name) => ["reed_" + name + ".flac", "Aerophones/Edge-blown Aerophones/Pipe Organ/Loud Pedal/Rode_Pedal_" + name + ".wav"] as const),
    ],
  },
  {
    folder: "glass",
    author: "Versilian Studios と協力者（VCSL）",
    license: "CC0",
    url: raw("sgossner/VCSL", "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"),
    files: [
      ...["E3", "G3", "D4"].map((name) => ["vibes_" + name + ".flac", "Idiophones/Struck Idiophones/Vibraphone/Bowed/Vibes_bowed_" + name + "_rr1_Main.wav"] as const),
      ["glass_D#4.flac", "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/glass1_D#4_Slow_1_Main.wav"],
      ["glass_F#4.flac", "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/glass2_F#4_Slow_1_Main.wav"],
      ["glass_A#4.flac", "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/glass3_A#4_Slow_1_Main.wav"],
      ["glass_D5.flac", "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/glass4_D5_Slow_2_Main.wav"],
      ...["E3", "G#3", "C4", "E4", "G#4", "C5", "E5"].map((name) => ["chime_" + name + ".flac", "Idiophones/Struck Idiophones/Hand Chimes/sus_" + name + "_r01_main.wav"] as const),
    ],
  },
  {
    folder: "kick",
    author: "Karoryfer Samples",
    license: "CC0",
    url: raw("sfzinstruments/karoryfer.big-rusty-drums", "f07ce00df34a46b6b08375be56fe116cf15782bc"),
    files: many([1, 2, 3], (take) => [["low_" + String(take) + ".flac", "Samples/kick_24/kick/kick/k_vl14_rr" + String(take) + ".flac"] as const]),
  },
  {
    folder: "kick",
    author: "Karoryfer Samples",
    license: "CC0",
    url: raw("sfzinstruments/karoryfer.unruly-drums", "9bf75c2a1392f190cd1c264645653629f0b3a097"),
    files: [["knock.flac", "Samples/k20/out/rr1/kick_dirtiest_vl8_rr1.flac"]],
  },
  {
    folder: "kick",
    author: "DrumGizmo（DRSKit）",
    license: "CC BY 4.0",
    url: raw("sfzinstruments/DrumGizmo.DRSKit", "b01448990a31f722542f1812e56159a97a6a2a82"),
    files: [["click.flac", "DrumGizmo/DRSKit/Samples/Kdrum_with_contact/22-Kdrum_with_contact-Kdrum_front.flac"]],
  },
  {
    folder: "snare",
    author: "DrumGizmo（DRSKit）",
    license: "CC BY 4.0",
    url: raw("sfzinstruments/DrumGizmo.DRSKit", "b01448990a31f722542f1812e56159a97a6a2a82"),
    files: [
      ...many([47, 48, 49], (take) =>
        ["Snare_top", "Snare_bottom", "OHL", "OHR", "AmbL", "AmbR"].map(
          (mic) => ["main" + String(take) + "_" + mic + ".flac", "DrumGizmo/DRSKit/Samples/Snare/" + String(take) + "-Snare-" + mic + ".flac"] as const,
        ),
      ),
      ...many([10, 12, 14, 16, 18, 20, 22, 24, 26, 28], (take) =>
        ["Snare_top", "Snare_bottom", "OHL", "OHR"].map(
          (mic) => ["soft" + String(take) + "_" + mic + ".flac", "DrumGizmo/DRSKit/Samples/Snare/" + String(take) + "-Snare-" + mic + ".flac"] as const,
        ),
      ),
    ],
  },
  {
    folder: "snare",
    author: "Karoryfer Samples",
    license: "CC0",
    url: raw("sfzinstruments/karoryfer.frankensnare", "9151c2d79fcbb73c65d63f78918d4ba7abc91a81"),
    files: [
      ...many([1, 2, 3, 4], (take) =>
        ["top", "btm", "oh"].map((mic) => ["rim" + String(take) + "_" + mic + ".flac", "Samples/14a_rimshot/" + mic + "/sr_vl3_rr" + String(take) + ".flac"] as const),
      ),
      ...many([1, 2, 3, 4], (take) => [["wire" + String(take) + ".flac", "Samples/14p_basic/btm/sn_vl9_rr" + String(take) + ".flac"] as const]),
    ],
  },
  {
    folder: "cymbal",
    author: "Karoryfer Samples",
    license: "CC0",
    url: raw("sfzinstruments/karoryfer.big-rusty-drums", "f07ce00df34a46b6b08375be56fe116cf15782bc"),
    files: [
      ...many([3, 4, 5, 6], (level) => many([1, 2, 3], (take) => [["hat" + String(level) + "_" + String(take) + ".flac", "Samples/hihat_14/cl/cl/ht_cl_vl" + String(level) + "_rr" + String(take) + ".flac"] as const])),
      ...many([4, 5, 6], (level) => many([1, 2, 3], (take) => [["loose" + String(level) + "_" + String(take) + ".flac", "Samples/hihat_14/lc/cl/ht_lc_vl" + String(level) + "_rr" + String(take) + ".flac"] as const])),
      ...many([1, 2, 3], (take) => [["open_" + String(take) + ".flac", "Samples/hihat_14/open/cl/ht_open_vl6_rr" + String(take) + ".flac"] as const]),
      ...many([1, 2, 3], (take) => [["half_" + String(take) + ".flac", "Samples/hihat_14/ho/cl/ht_ho_vl4_rr" + String(take) + ".flac"] as const]),
      ...many([5, 7, 9], (level) => many([1, 2, 3], (take) => [["ride" + String(level) + "_" + String(take) + ".flac", "Samples/ride_22/rd/oh/rd_vl" + String(level) + "_rr" + String(take) + ".flac"] as const])),
      ...many([1, 2, 3], (take) => [["bell_" + String(take) + ".flac", "Samples/ride_22/bl/oh/rd_bl_vl4_rr" + String(take) + ".flac"] as const]),
      ...many([1, 2], (take) => [["crash_" + String(take) + ".flac", "Samples/crash_17/cr/oh/cr_vl5_rr" + String(take) + ".flac"] as const]),
    ],
  },
];

const ROOMS = [["minster.wav", "york-minster", "york-minster/stereo/minster1_000_ortf_48k.wav"]] as const;

const fetchTo = async (url: string, path: string): Promise<void> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status) + " " + url);
  mkdirSync(dirname(path), { recursive: true });
  const body = new Uint8Array(await response.arrayBuffer());
  if (url.endsWith(".wav") && path.endsWith(".flac")) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", "pipe:0", "-c:a", "flac", "-compression_level", "8", path], { input: body });
    return;
  }
  writeFileSync(path, body);
};

if (import.meta.main) {
  const jobs = SOURCES.flatMap((source) =>
    source.files.map(([local, remote]) => ({
      path: join(ASSETS, source.folder, local),
      url: source.url + remote.split("/").map(encodeURIComponent).join("/"),
    })),
  ).filter((job) => !existsSync(job.path));
  console.log("取得するファイル " + String(jobs.length));
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let job = jobs.shift(); job !== undefined; job = jobs.shift()) await fetchTo(job.url, job.path);
    }),
  );
  for (const [local, name, inside] of ROOMS) {
    const path = join(ASSETS, "room", local);
    if (existsSync(path)) continue;
    const folder = mkdtempSync(join(tmpdir(), "room-"));
    await fetchTo("https://webfiles.york.ac.uk/OPENAIR/IRs/" + name + "/" + name + ".zip", join(folder, "room.zip"));
    execFileSync("unzip", ["-q", "-o", join(folder, "room.zip"), "-d", folder]);
    mkdirSync(dirname(path), { recursive: true });
    execFileSync("cp", [join(folder, inside), path]);
    rmSync(folder, { recursive: true });
  }
}
