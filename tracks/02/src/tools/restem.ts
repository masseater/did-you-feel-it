import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

const place = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const data = { songPath: place("../song.ts"), cache: place("../../.cache"), out: place("../../out") };
type Task = { kind: string; name: string };
const run = async (tasks: Task[]): Promise<void> => {
  const queue = [...tasks];
  await Promise.all(Array.from({ length: Math.min(4, tasks.length) }, () => new Promise<void>((settle, fail) => {
    const worker = new Worker(new URL("../../../../common/src/render-worker.ts", import.meta.url), { workerData: data, resourceLimits: { maxOldGenerationSizeMb: 8192 } });
    const next = (): void => { const task = queue.shift(); if (task === undefined) { void worker.terminate().then(() => settle()); return; } worker.postMessage(task); };
    worker.on("message", (done: { task: Task; error?: string; ms: number; peakDb: number }) => {
      if (done.error !== undefined) { fail(new Error(done.task.name + " " + done.error)); return; }
      console.log(done.task.kind, done.task.name, (done.ms / 1000).toFixed(1) + "s", done.peakDb.toFixed(1));
      next();
    });
    worker.on("error", fail);
    next();
  })));
};
const [parts = "", stems = "", returns = ""] = process.argv.slice(2);
const list = (kind: string, names: string): Task[] => names.split(",").filter((name) => name !== "").map((name) => ({ kind, name }));
await run(list("part", parts));
await run(list("stem", stems));
await run(list("return", returns));
