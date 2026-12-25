import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dirname;
const CDN = "https://cdn.mos.musicradar.com/audio/";

const ZIPS: ReadonlyArray<readonly [folder: string, url: string]> = [
  ["drums", CDN + "samples/musicradar-drum-samples.zip"],
  ["breaks", CDN + "samples/musicradar-drum-break-samples.zip"],
  ["bespoke", CDN + "samples/musicradar-free-bespoke-breaks-samples.zip"],
  ["dnb170", CDN + "samples/musicradar-drumnbass-170bpm.zip"],
  ["household", CDN + "samples/musicradar-household-rhythm-samples.zip"],
  ["jungle90s", CDN + "musicradar-90s-jungle-samples.zip"],
  ["dnb-essentials", CDN + "musicradar-drum-and-bass-essentials-samples.zip"],
];

const wanted = process.argv.slice(2);
for (const [folder, url] of ZIPS) {
  if (wanted.length > 0 && !wanted.includes(folder)) continue;
  const target = join(HERE, "packs", folder);
  if (existsSync(target)) continue;
  mkdirSync(target, { recursive: true });
  const zip = join(target, "pack.zip");
  try {
    execFileSync("curl", ["-sSfL", "-m", "600", "-o", zip, url]);
    execFileSync("unzip", ["-qo", zip, "-d", target]);
  } catch (cause) {
    rmSync(target, { recursive: true, force: true });
    throw new Error("素材を取れません: " + url, { cause });
  }
  rmSync(zip);
  rmSync(join(target, "__MACOSX"), { recursive: true, force: true });
  console.log("取った " + folder);
}
