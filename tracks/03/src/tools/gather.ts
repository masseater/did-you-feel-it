import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ASSETS, assetPath, SOURCES, type Asset } from "../assets.ts";

const cloned = process.argv[2];

const download = async (address: string): Promise<Buffer> => {
  const response = await fetch(address);
  if (!response.ok) throw new Error(address + " " + String(response.status));
  return Buffer.from(await response.arrayBuffer());
};

const load = async (item: Asset): Promise<Buffer> => {
  if ("from" in item) {
    const { repository, commit } = SOURCES[item.from];
    const near = cloned === undefined ? undefined : join(cloned, repository.split("/")[1] ?? "", item.path);
    if (near !== undefined && existsSync(near)) return readFileSync(near);
    const place = item.path.split("/").map(encodeURIComponent);
    return download(["https://raw.githubusercontent.com", repository, commit, ...place].join("/"));
  }
  const body = await download(item.url);
  if (item.inside === undefined) return body;
  const folder = mkdtempSync(join(tmpdir(), "gather-"));
  writeFileSync(join(folder, "bundle.zip"), body);
  return execFileSync("unzip", ["-p", join(folder, "bundle.zip"), item.inside], { maxBuffer: 2 ** 28 });
};

const LOCK = fileURLToPath(new URL("../assets.lock.json", import.meta.url));
const known = existsSync(LOCK) ? (JSON.parse(readFileSync(LOCK, "utf8")) as Record<string, string>) : {};
const found: Record<string, string> = {};
for (const [name, item] of Object.entries(ASSETS)) {
  const file = assetPath(name);
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, await load(item));
  }
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (known[name] !== undefined && known[name] !== hash) throw new Error(name + " の中身が控えと違います: " + hash);
  found[name] = hash;
}
writeFileSync(LOCK, JSON.stringify(found, null, 1) + "\n");
console.log(String(Object.keys(found).length) + " 個の素材がそろった");
