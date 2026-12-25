import { execFile } from "node:child_process";
import { createWriteStream, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { createZipArchive, ZipEntry } from "node:zlib";
import { tagsOf } from "../common/src/index.ts";
import { fileName, folderOf, OUT, scoreOf } from "./finished.ts";
import { ORDER } from "./order.ts";

const run = promisify(execFile);
const wanted = process.argv.slice(2).map(Number);

const soundOf = async (path: string): Promise<string> =>
  (await run("ffmpeg", ["-v", "error", "-i", path, "-map", "0:a", "-c:a", "pcm_s24le", "-f", "md5", "-"])).stdout;

const pack = async (wav: string, flac: string, tags: string[]): Promise<void> => {
  await run("ffmpeg", ["-v", "error", "-y", "-i", wav, "-map", "0:a", "-map_metadata", "-1", ...tags, "-c:a", "flac", "-compression_level", "8", flac]);
  if ((await soundOf(wav)) !== (await soundOf(flac))) throw new Error(wav + " の音が変わっています");
};

const each = async <T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> => {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: availableParallelism() }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
};

mkdirSync(join(OUT, "parts"), { recursive: true });

for (const [index, { track }] of ORDER.entries()) {
  if (wanted.length > 0 && !wanted.includes(track)) continue;
  const { title, bpm } = scoreOf(track);
  const source = folderOf(track);
  const stems = globSync(join(source, "stems", "*.wav")).toSorted();
  const midi = globSync(join(source, "midi", "*.mid")).toSorted();
  if (stems.length === 0 || midi.length === 0) throw new Error(title + " のパート別の音か MIDI がありません");
  const folder = mkdtempSync(join(tmpdir(), "parts-"));
  try {
    const flacOf = (wav: string): string => join(folder, basename(wav, ".wav") + ".flac");
    await each(stems, (wav) => pack(wav, flacOf(wav), tagsOf({ title: title + " (" + basename(wav, ".wav") + ")", track: index + 1 })));
    const name = fileName(index + 1, title);
    const inside = name + " (" + String(Number(bpm.toFixed(3))) + " BPM)";
    const entries = await Promise.all([
      ...stems.map((wav) => ZipEntry.create(inside + "/stems/" + basename(flacOf(wav)), readFileSync(flacOf(wav)), { method: "store" })),
      ...midi.map((path) => ZipEntry.create(inside + "/midi/" + basename(path), readFileSync(path))),
    ]);
    const zip = join(OUT, "parts", name + ".zip");
    await pipeline(createZipArchive(entries), createWriteStream(zip));
    console.log([name.padEnd(30), "音 " + String(stems.length) + " 本", "MIDI " + String(midi.length) + " 本", (statSync(zip).size / 1e6).toFixed(0) + " MB"].join("  "));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
