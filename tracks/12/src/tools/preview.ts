import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { clip, db, limit, loudness, mixInto, scale, SR, stereo, type Stereo } from "../../../../common/src/index.ts";
import { glueOf } from "./finish.ts";
import { readRaw, writeWav } from "../../../../common/src/wav.ts";
import song from "../song.ts";
import { GRID } from "../plan.ts";
import { windowOf } from "../time.ts";
import { bands, CENTERS } from "./bands.ts";

const args = Object.fromEntries(process.argv.slice(2).filter((item) => item.startsWith("--")).map((item) => { const [key = "", value = "1"] = item.slice(2).split("="); return [key, value]; }));
const [fromText = "28", toText = "40"] = process.argv.slice(2).filter((item) => !item.startsWith("--"));
const from = Number(fromText);
const to = Number(toText);
const lead = Math.min(2, from);
const cache = "/dev/shm/t12-" + (args["tag"] ?? "preview");
mkdirSync(cache, { recursive: true });
const grid = windowOf(GRID, [from - lead, to], 1);
const only = args["only"]?.split(",");
const parts = Object.keys(song.parts).filter((name) => only === undefined || only.includes(name) || !existsSync(cache + "/part-" + name + ".f32") || statSync(cache + "/part-" + name + ".f32").size !== grid.length * 8);

const run = async (tasks: Array<{ kind: string; name: string }>): Promise<void> => {
  const queue = [...tasks];
  await Promise.all(workers.map((worker) => new Promise<void>((settle, fail) => {
    const next = (): void => { const task = queue.shift(); if (task === undefined) { worker.removeAllListeners("message"); settle(); return; } worker.postMessage(task); };
    worker.on("message", (done: { kind: string; name: string; ms: number; error?: string }) => {
      if (done.error !== undefined) { fail(new Error(done.name + "\n" + done.error)); return; }
      if (done.ms > 6000) console.log(done.kind, done.name, (done.ms / 1000).toFixed(1) + " s");
      next();
    });
    next();
  })));
};

const workers = Array.from({ length: 4 }, () => new Worker(new URL("./preview-worker.ts", import.meta.url), { workerData: { from: from - lead, to, tail: 1, cache } }));
await run(parts.map((name) => ({ kind: "part", name })));
await run(Object.keys(song.stems).map((name) => ({ kind: "stem", name })));
await run(Object.keys(song.returns ?? {}).map((name) => ({ kind: "return", name })));
for (const worker of workers) void worker.terminate();

const skip = Math.round(lead * 16 * GRID.stepSec * SR);
const until = grid.length - SR;
const cut = (audio: Stereo): Stereo => ({ left: audio.left.slice(skip, until), right: audio.right.slice(skip, until) });
const total = stereo(grid.length);
const rows: string[] = [];
const level = (audio: Stereo): string => loudness(cut(audio)).integrated.toFixed(1).padStart(6);
const show = (values: readonly number[]): string => values.map((value) => value.toFixed(1).padStart(6)).join("");
for (const [kind, names] of [["stem", Object.keys(song.stems)], ["return", Object.keys(song.returns ?? {})]] as const) {
  for (const name of names) {
    const audio = readRaw(cache + "/" + kind + "-" + name + ".f32");
    mixInto(total, audio, 0);
    const loud = loudness(cut(audio)).integrated;
    if (loud > -60) rows.push((kind + " " + name).padEnd(15) + loud.toFixed(1).padStart(6) + " |" + show(bands(cut(audio).left, cut(audio).right).level));
  }
}
const push = Number(args["push"] ?? "0");
const glued = glueOf(total, song.master);
const mastered = limit(clip(scale(glued, db(push)), { ceilingDb: 0.2, softness: song.master.clipSoftness ?? 0.35 }), { ceilingDb: -1.1, lookaheadMs: 1.5, releaseMs: 45 });
const finished = bands(cut(mastered).left, cut(mastered).right);
console.log("".padEnd(15), "LUFS |" + CENTERS.map((value) => String(value).padStart(6)).join(""));
console.log("参照".padEnd(13), "  -8.4 |  -9.1  -4.8  -9.5 -10.4 -10.2 -12.3 -14.9 -17.5 -17.1 -24.5");
console.log("mix".padEnd(15) + level(total) + " |" + show(bands(cut(total).left, cut(total).right).level));
console.log("master".padEnd(15) + level(mastered) + " |" + show(finished.level) + " | 広がり" + finished.width.map((value) => value.toFixed(0).padStart(4)).join(""));
for (const row of rows) console.log(row);
const segments = (args["seg"] ?? "").split(",").filter((item) => item !== "").map((item) => item.split("-").map(Number) as [number, number]);
if (segments.length > 0) {
  const piece = (audio: Stereo, [a, b]: [number, number]): Stereo => { const p = grid.sample(a * 16); const q = grid.sample(b * 16); return { left: audio.left.slice(p, q), right: audio.right.slice(p, q) }; };
  const line = (name: string, audio: Stereo): void => console.log(name.padEnd(16) + segments.map((segment) => { const value = loudness(piece(audio, segment)).integrated; return (value < -80 ? "-" : value.toFixed(1)).padStart(9); }).join(""));
  console.log("区間".padEnd(14) + segments.map(([a, b]) => (a + "-" + b).padStart(9)).join(""));
  line("master", mastered);
  line("mix", total);
  for (const [kind, names] of [["stem", Object.keys(song.stems)], ["return", Object.keys(song.returns ?? {})]] as const) for (const name of names) line(kind + " " + name, readRaw(cache + "/" + kind + "-" + name + ".f32"));
  for (const segment of segments) { const cutout = piece(mastered, segment); console.log(("帯域 " + segment.join("-")).padEnd(18) + show(bands(cutout.left, cutout.right).level)); }
}
if (args["parts"] !== undefined) for (const name of Object.keys(song.parts)) {
  const audio = readRaw(cache + "/part-" + name + ".f32");
  const loud = loudness(cut(audio)).integrated;
  if (loud > -70) console.log(("  part " + name).padEnd(18) + loud.toFixed(1).padStart(6) + " |" + show(bands(cut(audio).left, cut(audio).right).level));
}
writeWav(cache + "/mix.wav", cut(mastered), 24);
writeFileSync(cache + "/range.json", JSON.stringify({ from, to }));
