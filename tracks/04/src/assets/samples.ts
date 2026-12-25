import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { fade, hz, normalize, SR, toMono, writeWav, readAudio, trimStart, type Stereo } from "../../../../common/src/index.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const ASSETS = join(ROOT, "assets");
const SOURCES = process.env["SAMPLE_SOURCES"] ?? join(ROOT, ".cache", "sources");

type Repo = { url: string; commit: string; license: string };

const REPOS = {
  guitar: { url: "https://github.com/sfzinstruments/karoryfer.black-and-green-guitars", commit: "b3b3249d37dc977a1a297bd2dc053e6d9b6b805c", license: "CC0-1.0" },
  rhodes: { url: "https://github.com/sfzinstruments/jlearman.jRhodes3d", commit: "4508215a0ec6613a2af19d6f4dc7b329e0e7bba0", license: "CC BY 4.0" },
  upright: { url: "https://github.com/sfzinstruments/karoryfer.sneakybass", commit: "cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d", license: "CC0-1.0" },
  voice: { url: "https://github.com/sfzinstruments/legato_vocal_tutorial", commit: "fac6461ee4c7f498b23246eced644616fa58d2ec", license: "CC0-1.0" },
  brushes: { url: "https://github.com/sfzinstruments/karoryfer.swirly-drums", commit: "c40dafe0011cb2e54c0c220ff0fa308a11fc60f5", license: "CC0-1.0" },
  sticks: { url: "https://github.com/sfzinstruments/virtuosity_drums", commit: "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc", license: "CC0-1.0" },
  snares: { url: "https://github.com/sfzinstruments/karoryfer.frankensnare", commit: "9151c2d79fcbb73c65d63f78918d4ba7abc91a81", license: "CC0-1.0" },
  kicks: { url: "https://github.com/sfzinstruments/karoryfer.big-rusty-drums", commit: "f07ce00df34a46b6b08375be56fe116cf15782bc", license: "CC0-1.0" },
  body: { url: "https://github.com/sfzinstruments/body_percussion", commit: "4ac9d8966679c648b62fa10a188179e186b97f24", license: "CC0-1.0" },
  orchestra: { url: "https://github.com/sgossner/VCSL", commit: "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e", license: "CC0-1.0" },
  strings: { url: "https://github.com/sgossner/VSCO-2-CE", commit: "440300901dfe9275fd84e0b7763af1f8443ae62e", license: "CC0-1.0" },
} as const satisfies Record<string, Repo>;

type RepoName = keyof typeof REPOS;

type Job = {
  id: string;
  repo: RepoName;
  path: string;
  midi?: number;
  sec: number;
  fadeSec?: number;
  trim?: boolean;
  mixWith?: { path: string; gainDb: number };
};

const NAMES = ["c", "db", "d", "eb", "e", "f", "gb", "g", "ab", "a", "bb", "b"];
const written = (sounding: number, shift: number): string => {
  const value = sounding + shift;
  return NAMES[value % 12]! + String(Math.floor(value / 12) - 1);
};

const span = (from: number, to: number, by = 1): number[] =>
  Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, index) => from + index * by);

const RHODES: ReadonlyArray<readonly [number, string]> = [
  [45, "A2"], [50, "D3"], [55, "G3"], [59, "B3"], [62, "D4"], [65, "F4"], [71, "B4"], [76, "E5"], [81, "A5"], [86, "D6"],
];

const VIOLINS: ReadonlyArray<readonly [number, string]> = [
  [69, "A3"], [72, "C4"], [76, "E4"], [79, "G4"], [83, "B4"], [86, "D5"],
];

const jobs: Job[] = [
  ...span(52, 82).map((midi): Job => ({ id: "steel/" + String(midi), repo: "guitar", path: "Samples/green/ord/twang_" + written(midi, 12) + "_mf_rr1.wav", midi, sec: 5.2, trim: true })),
  ...span(54, 78).flatMap((midi) =>
    [1, 2].map((turn): Job => ({ id: "mute/" + String(midi) + "-" + String(turn), repo: "guitar", path: "Samples/green/stac/staccato_" + written(midi, 12) + "_rr" + String(turn) + ".wav", midi, sec: 0.9, trim: true })),
  ),
  ...RHODES.flatMap(([midi, name]) =>
    [2, 4].map((level): Job => ({ id: "rhodes/" + String(midi) + "-" + String(level), repo: "rhodes", path: "jRhodes3d-mono/A_" + String(midi).padStart(3, "0") + "__" + name + "_" + String(level) + ".flac", midi, sec: 6, trim: true })),
  ),
  ...span(28, 52).flatMap((midi) =>
    [1, 2].map((turn): Job => ({ id: "upright/" + String(midi) + "-" + String(turn), repo: "upright", path: "Samples/finger/sneakybass_" + written(midi, 12) + "_finger_rr" + String(turn) + ".wav", midi, sec: 2.4, trim: true })),
  ),
  ...span(40, 58).map((midi): Job => ({ id: "hum/" + String(midi), repo: "voice", path: "Samples/vowel_sustain/a/vowel_a_" + written(midi, 12) + ".wav", midi, sec: 6 })),
  ...VIOLINS.map(([midi, name]): Job => ({ id: "violins/" + String(midi), repo: "strings", path: "Strings/Violin Section/susVib/VlnEns_susVib_" + name + "_v1.wav", midi, sec: 9 })),
  ...span(1, 4).map((turn): Job => ({ id: "kick/room-" + String(turn), repo: "sticks", path: "Samples/kickmic/kick/kickmic_kick_snoff_vl4_rr" + String(turn) + ".flac", sec: 1, trim: true })),
  ...span(1, 2).map((turn): Job => ({ id: "kick/deep-" + String(turn), repo: "kicks", path: "Samples/kick_24/kick/kick/k_vl14_rr" + String(turn) + ".flac", sec: 1, trim: true })),
  ...[33, 34, 35, 36].map((level): Job => ({ id: "snare/main-" + String(level), repo: "sticks", path: "Samples/snaremic/snare/snaremic_snare_center_vl" + String(level) + ".flac", mixWith: { path: "Samples/oh/snare/oh_snare_center_vl" + String(level) + ".flac", gainDb: -3 }, sec: 1.2, trim: true })),
  ...[9, 10, 11, 12].map((level): Job => ({ id: "snare/rim-" + String(level), repo: "sticks", path: "Samples/snaremic/snare/snaremic_snare_rimshot_vl" + String(level) + ".flac", mixWith: { path: "Samples/oh/snare/oh_snare_rimshot_vl" + String(level) + ".flac", gainDb: -3 }, sec: 1.2, trim: true })),
  ...span(1, 4).map((turn): Job => ({ id: "snare/tight-" + String(turn), repo: "snares", path: "Samples/12_basic/top/sn_vl7_rr" + String(turn) + ".flac", sec: 0.8, trim: true })),
  ...span(1, 4).map((turn): Job => ({ id: "snare/crack-" + String(turn), repo: "snares", path: "Samples/14a_rimshot/top/sr_vl3_rr" + String(turn) + ".flac", sec: 0.8, trim: true })),
  ...[4, 8, 12, 16, 20, 24].map((level): Job => ({ id: "ghost/" + String(level).padStart(2, "0"), repo: "sticks", path: "Samples/snaremic/snare/snaremic_snare_center_vl" + String(level) + ".flac", mixWith: { path: "Samples/oh/snare/oh_snare_center_vl" + String(level) + ".flac", gainDb: 0 }, sec: 0.5, trim: true })),
  ...[12, 14, 16].map((level): Job => ({ id: "stick/" + String(level), repo: "sticks", path: "Samples/snaremic/snare/snaremic_snare_crossstick_vl" + String(level) + ".flac", sec: 0.6, trim: true })),
  ...[3, 6, 9, 12].flatMap((level) =>
    span(1, 4).map((turn): Job => ({ id: "brush/" + String(level).padStart(2, "0") + "-" + String(turn), repo: "brushes", path: "Samples/snare_main/snare_hit_vl" + String(level) + "_rr" + String(turn) + "_top.wav", mixWith: { path: "Samples/snare_main/snare_hit_vl" + String(level) + "_rr" + String(turn) + "_btm.wav", gainDb: 0 }, sec: 0.7, trim: true })),
  ),
  ...[1, 2, 3, 4].flatMap((level) => span(1, 2).map((turn): Job => ({ id: "stir/" + String(level) + "-" + String(turn), repo: "brushes", path: "Samples/snare_stir/stir_dl" + String(level) + "_rr" + String(turn) + ".wav", sec: 6 }))),
  ...[1, 2, 3, 4].flatMap((level) => span(1, 4).map((turn): Job => ({ id: "hat/closed-" + String(level) + "-" + String(turn), repo: "sticks", path: "Samples/oh/hh/oh_hh_closed_vl" + String(level) + "_rr" + String(turn) + ".flac", sec: 0.4, trim: true }))),
  ...[1, 2, 3].flatMap((level) => span(1, 3).map((turn): Job => ({ id: "hat/open-" + String(level) + "-" + String(turn), repo: "sticks", path: "Samples/oh/hh/oh_hh_open_vl" + String(level) + "_rr" + String(turn) + ".flac", sec: 1.2, trim: true }))),
  ...[4, 8, 12].flatMap((level) => span(1, 4).map((turn): Job => ({ id: "hat/brush-" + String(level).padStart(2, "0") + "-" + String(turn), repo: "brushes", path: "Samples/hat_tight/hh_tight_vl" + String(level) + "_rr" + String(turn) + ".wav", sec: 0.35, trim: true }))),
  ...[1, 2, 3].flatMap((level) => span(1, 4).map((turn): Job => ({ id: "ride/bow-" + String(level) + "-" + String(turn), repo: "sticks", path: "Samples/oh/flatride/oh_flatride_ride_vl" + String(level) + "_rr" + String(turn) + ".flac", sec: 1.8, trim: true }))),
  ...[1, 2, 3].flatMap((level) => span(1, 3).map((turn): Job => ({ id: "ride/bell-" + String(level) + "-" + String(turn), repo: "sticks", path: "Samples/oh/ride/oh_ride_bell_vl" + String(level) + "_rr" + String(turn) + ".flac", sec: 2, trim: true }))),
  ...span(1, 2).map((turn): Job => ({ id: "crash/" + String(turn), repo: "sticks", path: "Samples/oh/crash/oh_crash_crash_vl3_rr" + String(turn) + ".flac", sec: 6, trim: true })),
  ...span(1, 4).map((turn): Job => ({ id: "snap/" + String(turn), repo: "body", path: "Samples/body/snap_" + (turn % 2 === 0 ? "r" : "l") + "_rr" + String(turn) + ".wav", sec: 0.5, trim: true })),
  ...span(1, 4).map((turn): Job => ({ id: "clap/" + String(turn), repo: "body", path: "Samples/body/fingerclap_vl2_rr" + String(turn) + ".wav", sec: 0.5, trim: true })),
  ...(["Down", "Up"] as const).flatMap((way) => span(1, 2).map((turn): Job => ({ id: "shaker/" + way.toLowerCase() + "-" + String(turn), repo: "orchestra", path: "Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_" + way + "_rr" + String(turn) + ".wav", sec: 0.18 }))),
  ...span(1, 3).map((turn): Job => ({ id: "ocean/" + String(turn), repo: "orchestra", path: "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_" + String(turn) + "_Mid.wav", sec: 30 })),
  ...(["2s", "4s", "7.5s"] as const).map((length): Job => ({ id: "swell/" + length, repo: "orchestra", path: "Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_cresc_" + length + ".wav", sec: 12 })),
  ...([[79, "G4_01"], [84, "C5_02"], [91, "G5_01"], [96, "C6_01"]] as const).map(([midi, name]): Job => ({ id: "glock/" + String(midi), repo: "orchestra", path: "Idiophones/Struck Idiophones/Glockenspiel/glock_soft_" + name + ".wav", midi, sec: 3, trim: true })),
];

const run = (command: string, args: readonly string[]): string =>
  execFileSync(command, args, { encoding: "utf8", maxBuffer: 2 ** 28, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: "1" } });

const folderOf = (name: RepoName): string => join(SOURCES, REPOS[name].url.split("/").slice(-2).join("/"));

const gather = (): void => {
  for (const name of Object.keys(REPOS) as RepoName[]) {
    const { url, commit } = REPOS[name];
    const folder = folderOf(name);
    const wanted = [...new Set(jobs.filter((job) => job.repo === name).flatMap((job) => [job.path, ...(job.mixWith === undefined ? [] : [job.mixWith.path])]))];
    if (!existsSync(join(folder, ".git"))) {
      mkdirSync(dirname(folder), { recursive: true });
      run("git", ["clone", "-q", "--depth", "1", "--filter=blob:none", "--no-checkout", url, folder]);
      if (commit !== "HEAD") run("git", ["-C", folder, "fetch", "-q", "--depth", "1", "origin", commit]);
    }
    const missing = wanted.filter((path) => !existsSync(join(folder, path)));
    if (missing.length === 0) continue;
    const list = join(SOURCES, name + ".txt");
    writeFileSync(list, missing.join("\n"));
    run("git", ["-C", folder, "checkout", commit, "--pathspec-from-file=" + list]);
    console.log(name + " " + String(missing.length));
  }
};

const PERIODS = 8;

type Span = { waitSec: number; holdSec: number };

const RINGING: Span = { waitSec: 0.12, holdSec: 0.45 };
const MUTED: Span = { waitSec: 0.02, holdSec: 0.1 };

const tuningOf = (mono: Float32Array, midi: number, { waitSec, holdSec }: Span): number => {
  const expected = hz(midi);
  const size = Math.min(mono.length, Math.round(SR * 1.2));
  let loudest = 0;
  for (let index = 0; index < size; index += 1) if (Math.abs(mono[index]!) > Math.abs(mono[loudest]!)) loudest = index;
  const from = Math.min(mono.length - 1, loudest + Math.round(SR * waitSec));
  const count = Math.min(Math.round(SR * holdSec), mono.length - from);
  const center = (SR / expected) * PERIODS;
  const low = Math.floor(center * 0.955);
  const high = Math.ceil(center * 1.045);
  const values: number[] = [];
  for (let lag = low; lag <= high; lag += 1) {
    let cross = 0;
    let one = 1e-12;
    let other = 1e-12;
    for (let index = 0; index + lag < count; index += 1) {
      const x = mono[from + index]!;
      const y = mono[from + index + lag]!;
      cross += x * y;
      one += x * x;
      other += y * y;
    }
    values.push(cross / Math.sqrt(one * other));
  }
  let best = 1;
  for (let index = 1; index < values.length - 1; index += 1) if (values[index]! > values[best]!) best = index;
  const before = values[best - 1]!;
  const middle = values[best]!;
  const after = values[best + 1]!;
  const offset = (0.5 * (before - after)) / (before - 2 * middle + after || 1);
  const measured = (SR * PERIODS) / (low + best + offset);
  return 1200 * Math.log2(measured / expected);
};

const build = (job: Job): { id: string; cents?: number } => {
  const folder = folderOf(job.repo);
  let audio: Stereo = readAudio(join(folder, job.path));
  if (job.mixWith !== undefined) {
    const second = readAudio(join(folder, job.mixWith.path));
    const gain = 10 ** (job.mixWith.gainDb / 20);
    const length = Math.min(audio.left.length, second.left.length);
    audio = {
      left: Float32Array.from({ length }, (_, index) => audio.left[index]! + second.left[index]! * gain),
      right: Float32Array.from({ length }, (_, index) => audio.right[index]! + second.right[index]! * gain),
    };
  }
  if (job.trim === true) audio = trimStart(audio, -34, 1);
  const frames = Math.min(audio.left.length, Math.round(job.sec * SR));
  audio = fade({ left: audio.left.slice(0, frames), right: audio.right.slice(0, frames) }, 0.0004, Math.min(job.fadeSec ?? 0.06, job.sec * 0.3));
  audio = normalize(audio, -3);
  const target = join(ASSETS, job.id + ".flac");
  const draft = join(ROOT, ".cache", "assets", job.id.replaceAll("/", "_") + ".wav");
  writeWav(draft, audio, 24);
  mkdirSync(dirname(target), { recursive: true });
  run("ffmpeg", ["-v", "error", "-y", "-i", draft, "-c:a", "flac", "-compression_level", "8", target]);
  rmSync(draft);
  return job.midi === undefined ? { id: job.id } : { id: job.id, cents: Number(tuningOf(toMono(audio), job.midi, job.id.startsWith("mute/") ? MUTED : RINGING).toFixed(1)) };
};

if (isMainThread) {
  gather();
  const queue = [...jobs];
  const tuning: Record<string, number> = {};
  await Promise.all(
    Array.from(
      { length: availableParallelism() },
      () =>
        new Promise<void>((settle, fail) => {
          const worker = new Worker(import.meta.filename);
          const next = (): void => {
            const job = queue.shift();
            if (job === undefined) {
              void worker.terminate().then(() => settle());
              return;
            }
            worker.postMessage(job);
          };
          worker.on("message", (done: { id: string; cents?: number; error?: string }) => {
            if (done.error !== undefined) {
              fail(new Error(done.error));
              return;
            }
            if (done.cents !== undefined) tuning[done.id] = done.cents;
            next();
          });
          worker.on("error", fail);
          next();
        }),
    ),
  );
  const ordered = Object.fromEntries(Object.entries(tuning).toSorted(([one], [other]) => one.localeCompare(other, "en", { numeric: true })));
  writeFileSync(join(ASSETS, "tuning.json"), JSON.stringify(ordered, null, 1));
  const table = Object.values(REPOS).map((repo) => "| " + [repo.url, repo.commit, repo.license].join(" | ") + " |");
  writeFileSync(join(ASSETS, "SOURCES.md"), ["# 素材の出どころ", "", "| 取得元 | コミット | ライセンス |", "| --- | --- | --- |", ...table, ""].join("\n"));
  console.log(String(jobs.length) + " 個を書き出しました");
} else {
  parentPort?.on("message", (job: Job) => {
    try {
      parentPort?.postMessage(build(job));
    } catch (cause) {
      parentPort?.postMessage({ id: job.id, error: job.id + ": " + String(cause) });
    }
  });
}
