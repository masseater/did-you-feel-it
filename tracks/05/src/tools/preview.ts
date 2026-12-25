import { mkdirSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import {
  bandLevels,
  createGrid,
  barsOf,
  db,
  loudness,
  mixInto,
  peakOf,
  random,
  readRaw,
  scale,
  stereo,
  toDb,
  toStereo,
  truePeak,
  writeRaw,
  writeWav,
  type Grid,
  type RenderContext,
  type Song,
  type Stereo,
} from "../../../../common/src/index.ts";
import { master } from "../../../../common/src/master.ts";

const CACHE = new URL("../../.cache/" + (process.env["W"] ?? "preview") + "/", import.meta.url).pathname;
type Task = { kind: "part" | "stem" | "return"; name: string };

const load = async (): Promise<Song> => ((await import("../song.ts")) as { default: Song }).default;

const windowed = (song: Song, from: number, to: number, tail: number): Grid => {
  const full = createGrid(song.bpm, barsOf(song.sections), song.tailSec ?? 4);
  const offset = full.sample(from * 16);
  return {
    ...full,
    length: full.sample(to * 16) - offset + Math.round(tail * 48000),
    sample: (step) => full.sample(step) - offset,
  };
};

const run = async (task: Task, from: number, to: number): Promise<void> => {
  const song = await load();
  const grid = windowed(song, from, to, 0);
  const context = (name: string): RenderContext => ({
    name,
    grid,
    sections: song.sections,
    length: grid.length,
    random: (seed) => random(String(song.track) + "/" + name + "/" + seed),
  });
  const fit = (audio: Stereo): Stereo => {
    const out = stereo(grid.length);
    mixInto(out, audio, 0);
    return out;
  };
  const path = (kind: string, name: string): string => CACHE + kind + "." + name + ".f32";
  if (task.kind === "part") {
    writeRaw(path("part", task.name), fit(toStereo(song.parts[task.name]!.render(context(task.name)))));
    return;
  }
  if (task.kind === "stem") {
    const stem = song.stems[task.name]!;
    const mix = stereo(grid.length);
    for (const [name, part] of Object.entries(song.parts)) if (part.stem === task.name) mixInto(mix, readRaw(path("part", name)), 0);
    writeRaw(path("stem", task.name), scale(stem.insert === undefined ? mix : fit(stem.insert(mix, context(task.name))), db(stem.gain ?? 0)));
    return;
  }
  const target = song.returns![task.name]!;
  const mix = stereo(grid.length);
  for (const [name, stem] of Object.entries(song.stems)) {
    const level = stem.sends?.[task.name];
    if (level !== undefined) mixInto(mix, readRaw(path("stem", name)), 0, { gain: db(level) });
  }
  writeRaw(path("return", task.name), scale(fit(target.process(mix, context(task.name))), db(target.gain ?? 0)));
};

if (isMainThread) {
  const [fromS, toS, outS, onlyS] = process.argv.slice(2);
  const from = Number(fromS);
  const to = Number(toS);
  const out = outS ?? CACHE + "preview.wav";
  mkdirSync(CACHE, { recursive: true });
  const song = await load();
  const grid = windowed(song, from, to, 0);
  const started = performance.now();
  const spread = async (tasks: Task[]): Promise<void> => {
    const queue = [...tasks];
    await Promise.all(
      Array.from({ length: Math.min(4, tasks.length) }, () =>
        new Promise<void>((settle, fail) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { from, to }, resourceLimits: { maxOldGenerationSizeMb: 4096 } });
          const next = (): void => {
            const task = queue.shift();
            if (task === undefined) void worker.terminate().then(() => settle());
            else worker.postMessage(task);
          };
          worker.on("message", (error: string) => {
            if (error !== "") fail(new Error(error));
            else next();
          });
          worker.on("error", fail);
          next();
        }),
      ),
    );
  };
  const wanted = onlyS === undefined || onlyS === "" ? undefined : onlyS.split(",");
  await spread(Object.keys(song.parts).filter((name) => wanted === undefined || wanted.includes(name)).map((name) => ({ kind: "part", name })));
  await spread(Object.keys(song.stems).map((name) => ({ kind: "stem", name })));
  await spread(Object.keys(song.returns ?? {}).map((name) => ({ kind: "return", name })));
  const mix = stereo(grid.length);
  const rows: string[] = [];
  const add = (kind: string, name: string): void => {
    const audio = readRaw(CACHE + kind + "." + name + ".f32");
    mixInto(mix, audio, 0);
    const level = loudness(audio);
    const bands = bandLevels(audio);
    rows.push(
      (kind + " " + name).padEnd(16) +
        toDb(peakOf(audio)).toFixed(1).padStart(7) +
        level.integrated.toFixed(1).padStart(7) +
        "  " +
        Object.values(bands).map((value) => value.toFixed(0).padStart(4)).join(""),
    );
  };
  for (const name of Object.keys(song.stems)) add("stem", name);
  for (const name of Object.keys(song.returns ?? {})) add("return", name);
  const mastered = master(mix, song.master);
  writeWav(out, mastered.audio, 24);
  console.log("                   山    LUFS   sub bass lowM mid  hiM  pres air");
  for (const row of rows) console.log(row);
  const level = loudness(mastered.audio);
  console.log(
    "マスター " + level.integrated.toFixed(2) + " LUFS、押し込み " + mastered.gainDb.toFixed(1) + " dB、" + toDb(truePeak(mastered.audio)).toFixed(2) + " dBTP、" +
      Object.entries(bandLevels(mastered.audio)).map(([name, value]) => name + " " + value.toFixed(1)).join("、"),
  );
  writeFileSync(CACHE + "window.json", JSON.stringify({ from, to }));
  console.log(((performance.now() - started) / 1000).toFixed(1) + " 秒");
} else {
  const { from, to } = workerData as { from: number; to: number };
  parentPort!.on("message", (task: Task) => {
    run(task, from, to).then(
      () => parentPort!.postMessage(""),
      (cause: unknown) => parentPort!.postMessage(task.name + ": " + (cause instanceof Error ? (cause.stack ?? cause.message) : String(cause))),
    );
  });
}
