import { parentPort, workerData } from "node:worker_threads";
import { db, lengthOf, mixInto, random, scale, stereo, toStereo, type Stereo } from "../../../../common/src/index.ts";
import { readRaw, writeRaw } from "../../../../common/src/wav.ts";
import song from "../song.ts";
import { GRID } from "../plan.ts";
import { windowOf } from "../time.ts";

const { from, to, tail, cache } = workerData as { from: number; to: number; tail: number; cache: string };
const grid = windowOf(GRID, [from, to], tail);
const contextFor = (name: string) => ({ name, grid, sections: song.sections, length: grid.length, random: (seed: string) => random("12/" + name + "/" + seed) });
const fit = (audio: Stereo): Stereo => {
  if (lengthOf(audio) === grid.length) return audio;
  const out = stereo(grid.length);
  mixInto(out, audio, 0);
  return out;
};
const path = (kind: string, name: string): string => cache + "/" + kind + "-" + name + ".f32";

parentPort?.on("message", ({ kind, name }: { kind: "part" | "stem" | "return"; name: string }) => {
  const started = performance.now();
  try {
    let audio: Stereo;
    if (kind === "part") audio = fit(toStereo(song.parts[name]!.render(contextFor(name))));
    else if (kind === "stem") {
      const stem = song.stems[name]!;
      const mix = stereo(grid.length);
      for (const [part, { stem: target }] of Object.entries(song.parts)) if (target === name) mixInto(mix, readRaw(path("part", part)), 0);
      audio = scale(stem.insert === undefined ? mix : fit(stem.insert(mix, contextFor(name))), db(stem.gain ?? 0));
    } else {
      const target = song.returns![name]!;
      const mix = stereo(grid.length);
      for (const [stemName, stem] of Object.entries(song.stems)) {
        const level = stem.sends?.[name];
        if (level !== undefined) mixInto(mix, readRaw(path("stem", stemName)), 0, { gain: db(level) });
      }
      audio = scale(fit(target.process(mix, contextFor(name))), db(target.gain ?? 0));
    }
    writeRaw(path(kind, name), audio);
    parentPort?.postMessage({ kind, name, ms: performance.now() - started });
  } catch (cause) {
    parentPort?.postMessage({ kind, name, ms: 0, error: cause instanceof Error ? cause.stack : String(cause) });
  }
});
