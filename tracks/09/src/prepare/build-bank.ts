import { execFile, spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { fade, SR, stereo, type Stereo } from "../../../../common/src/index.ts";
import { writeWav } from "../../../../common/src/wav.ts";

export type Entry = { key: string; file: string; from?: number; sec: number; gainDb?: number };
export type Group = { ref: string; entries: Entry[] };
export type Slice = { key: string; at: number; length: number };

const run = promisify(execFile);

const decode = async (file: string): Promise<Stereo> => {
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-i", file, "-f", "f32le", "-ac", "2", "-af", "aresample=48000:resampler=soxr:precision=28", "-"],
    { maxBuffer: 2 ** 30, encoding: "buffer" },
  );
  const all = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength));
  const frames = all.length / 2;
  const out = stereo(frames);
  for (let index = 0; index < frames; index += 1) {
    out.left[index] = all[index * 2]!;
    out.right[index] = all[index * 2 + 1]!;
  }
  return out;
};

const onsetOf = (audio: Stereo, thresholdDb: number): number => {
  let peak = 0;
  for (let index = 0; index < audio.left.length; index += 1) {
    peak = Math.max(peak, Math.abs(audio.left[index]!), Math.abs(audio.right[index]!));
  }
  const floor = peak * 10 ** (thresholdDb / 20);
  for (let index = 0; index < audio.left.length; index += 1) {
    if (Math.abs(audio.left[index]!) >= floor || Math.abs(audio.right[index]!) >= floor) return index;
  }
  return 0;
};

const PRE = 48;

export const buildBank = async (
  name: string,
  assets: string,
  groups: readonly Group[],
  options: { thresholdDb?: number } = {},
): Promise<void> => {
  const queue = groups.map((group, index) => ({ group, index }));
  const done: Array<Array<{ key: string; audio: Stereo }>> = [];
  const worker = async (): Promise<void> => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      const decoded = new Map<string, Stereo>();
      for (const file of new Set([job.group.ref, ...job.group.entries.map((entry) => entry.file)])) {
        decoded.set(file, await decode(file));
      }
      const onset = onsetOf(decoded.get(job.group.ref)!, options.thresholdDb ?? -24);
      done[job.index] = job.group.entries.map((entry) => {
        const source = decoded.get(entry.file)!;
        const start = entry.from === undefined ? onset - PRE : Math.round(entry.from * SR);
        const length = Math.min(Math.round(entry.sec * SR), source.left.length - Math.max(0, start));
        const cut = stereo(Math.max(1, length));
        const gain = 10 ** ((entry.gainDb ?? 0) / 20);
        for (let index = 0; index < cut.left.length; index += 1) {
          cut.left[index] = (source.left[start + index] ?? 0) * gain;
          cut.right[index] = (source.right[start + index] ?? 0) * gain;
        }
        return { key: entry.key, audio: fade(cut, 0.0005, Math.min(0.03, entry.sec / 8)) };
      });
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const parts = done.flat();
  const total = parts.reduce((sum, part) => sum + part.audio.left.length, 0);
  const all = stereo(total);
  const slices: Slice[] = [];
  let at = 0;
  for (const part of parts) {
    all.left.set(part.audio.left, at);
    all.right.set(part.audio.right, at);
    slices.push({ key: part.key, at, length: part.audio.left.length });
    at += part.audio.left.length;
  }
  const wav = join(assets, name + ".wav");
  const flac = join(assets, name + ".flac");
  mkdirSync(dirname(wav), { recursive: true });
  writeWav(wav, all, 24);
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-c:a", "flac", "-sample_fmt", "s32", "-bits_per_raw_sample", "24", "-compression_level", "8", flac], { encoding: "utf8" });
  if (made.status !== 0) throw new Error(made.stderr);
  rmSync(wav);
  writeFileSync(join(assets, name + ".json"), JSON.stringify(slices));
  console.log(name, slices.length + " 本", (total / SR).toFixed(0) + " 秒");
};
