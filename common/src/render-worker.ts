import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";
import { db, lengthOf, mixInto, peakOf, random, scale, stereo, toDb, toStereo, type Stereo } from "./core.ts";
import { barsOf, createGrid } from "./score.ts";
import type { RenderContext, Song } from "./song.ts";
import { readRaw, writeRaw, writeWav } from "./wav.ts";

export type Task = { kind: "part" | "stem" | "return" | "export"; name: string; gainDb?: number };
export type Done = { task: Task; ms: number; peakDb: number; error?: string };

const { songPath, cache, out } = workerData as { songPath: string; cache: string; out: string };
const song = ((await import(pathToFileURL(songPath).href)) as { default: Song }).default;
const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec ?? 4);

const contextFor = (name: string): RenderContext => ({
  name,
  grid,
  sections: song.sections,
  length: grid.length,
  random: (seed) => random(String(song.track) + "/" + name + "/" + seed),
});

const raw = (kind: string, name: string): string => join(cache, kind, name + ".f32");

const ensureFinite = (audio: Stereo, name: string): void => {
  for (const channel of [audio.left, audio.right]) {
    for (let index = 0; index < channel.length; index += 1) {
      if (!Number.isFinite(channel[index]!)) {
        throw new Error(name + " の " + (index / 48000).toFixed(3) + " 秒に数でない値があります");
      }
    }
  }
};

const fit = (audio: Stereo): Stereo => {
  if (lengthOf(audio) === grid.length) return audio;
  const fitted = stereo(grid.length);
  mixInto(fitted, audio, 0);
  return fitted;
};

const renderPart = (name: string): Stereo => {
  const part = song.parts[name];
  if (part === undefined) throw new Error("パートがありません: " + name);
  return fit(toStereo(part.render(contextFor(name))));
};

const renderStem = (name: string): Stereo => {
  const stem = song.stems[name];
  if (stem === undefined) throw new Error("ステムがありません: " + name);
  const mix = stereo(grid.length);
  for (const [partName, part] of Object.entries(song.parts)) {
    if (part.stem === name) mixInto(mix, readRaw(raw("part", partName)), 0);
  }
  const processed = stem.insert === undefined ? mix : fit(stem.insert(mix, contextFor(name)));
  return scale(processed, db(stem.gain ?? 0));
};

const renderReturn = (name: string): Stereo => {
  const target = song.returns?.[name];
  if (target === undefined) throw new Error("リターンがありません: " + name);
  const mix = stereo(grid.length);
  for (const [stemName, stem] of Object.entries(song.stems)) {
    const level = stem.sends?.[name];
    if (level !== undefined) mixInto(mix, readRaw(raw("stem", stemName)), 0, { gain: db(level) });
  }
  return scale(fit(target.process(mix, contextFor(name))), db(target.gain ?? 0));
};

const run = (task: Task): Stereo => {
  if (task.kind === "part") return renderPart(task.name);
  if (task.kind === "stem") return renderStem(task.name);
  if (task.kind === "return") return renderReturn(task.name);
  const [kind, name] = task.name.split("/");
  const audio = scale(readRaw(raw(kind ?? "", name ?? "")), db(task.gainDb ?? 0));
  writeWav(join(out, "stems", (name ?? "") + ".wav"), audio, 24);
  return audio;
};

parentPort?.on("message", (task: Task) => {
  const started = performance.now();
  try {
    const audio = run(task);
    if (task.kind !== "export") {
      ensureFinite(audio, task.name);
      writeRaw(raw(task.kind, task.name), audio);
    }
    const done: Done = { task, ms: performance.now() - started, peakDb: toDb(peakOf(audio)) };
    parentPort?.postMessage(done);
  } catch (cause) {
    const error = cause instanceof Error ? (cause.stack ?? cause.message) : String(cause);
    const done: Done = { task, ms: performance.now() - started, peakDb: 0, error };
    parentPort?.postMessage(done);
  }
});
