import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const SHARED = "/mnt/project-files/album/tracks/";
const PARTS = ["concept.md", "package.json", "src", "out", "assets"];

const filesUnder = (path: string): string[] => {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => filesUnder(join(path, entry.name)));
};

const wavData = (file: Buffer): Buffer => {
  let offset = 12;
  while (offset + 8 <= file.length) {
    const size = file.readUInt32LE(offset + 4);
    if (file.toString("latin1", offset, offset + 4) === "data") return file.subarray(offset + 8, offset + 8 + size);
    offset += 8 + size + (size % 2);
  }
  return file;
};

const afterTag = (file: Buffer): Buffer => {
  if (file.toString("latin1", 0, 3) !== "ID3") return file;
  const size = [6, 7, 8, 9].reduce((total, index) => (total << 7) | (file[index]! & 127), 0);
  return file.subarray(10 + size);
};

const pngPixels = (file: Buffer): Buffer => {
  const pieces: Buffer[] = [];
  let offset = 8;
  while (offset + 8 <= file.length) {
    const size = file.readUInt32BE(offset);
    if (file.toString("latin1", offset + 4, offset + 8) === "IDAT") pieces.push(file.subarray(offset + 8, offset + 8 + size));
    offset += 12 + size;
  }
  return Buffer.concat(pieces);
};

const payload: Record<string, (file: Buffer) => Buffer> = {
  ".wav": wavData,
  ".mp3": afterTag,
  ".flac": afterTag,
  ".png": pngPixels,
};

export const digest = (path: string): string => {
  const file = readFileSync(path);
  return createHash("sha256")
    .update((payload[extname(path).toLowerCase()] ?? ((whole: Buffer) => whole))(file))
    .digest("hex");
};

const same = (first: string, second: string): boolean => existsSync(second) && digest(first) === digest(second);

export const publish = async (from: string, to: string, parts: readonly string[], cleaned: readonly string[]): Promise<void> => {
  const files = parts.flatMap((part) => filesUnder(join(from, part))).map((path) => relative(from, path));
  for (const file of files) {
    if (same(join(from, file), join(to, file))) continue;
    mkdirSync(dirname(join(to, file)), { recursive: true });
    copyFileSync(join(from, file), join(to, file));
  }
  const kept = new Set(files);
  for (const part of cleaned) {
    for (const path of filesUnder(join(to, part))) {
      if (!kept.has(relative(to, path))) rmSync(path);
    }
  }
  await wait(10_000);
  const broken = files.filter((file) => !same(join(from, file), join(to, file)));
  if (broken.length > 0) throw new Error("共有フォルダの中身が手元と違います: " + broken.join("、"));
  const megabytes = files.reduce((total, file) => total + statSync(join(from, file)).size, 0) / 1e6;
  console.log(to + " に " + String(files.length) + " ファイル、" + megabytes.toFixed(1) + " MB を置いた");
};

if (import.meta.main) {
  const root = resolve(process.argv[2] ?? ".");
  const track = basename(root);
  if (!/^\d\d$/u.test(track)) throw new Error("tracks/NN のフォルダを渡してください: " + root);
  if (!existsSync(join(root, "concept.md"))) throw new Error("concept.md がありません: " + root);
  await publish(root, join(SHARED, track), PARTS, ["src", "out", "assets"]);
}
