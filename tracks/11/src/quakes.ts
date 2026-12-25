import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { hz, midi } from "../../../common/src/index.ts";
import { ASSETS, COMMON } from "./source.ts";

const Gb1 = hz(midi("Gb1"));
const Ab1 = hz(midi("Ab1"));
const Bb1 = hz(midi("Bb1"));

const quakes: ReadonlyArray<{ name: string; station: string; start: string; end: string; speed: number }> = [
  { name: "kuril-0325", station: "MAJO", start: "2020-03-25T02:49:00", end: "2020-03-25T03:40:00", speed: Ab1 * 20 },
  { name: "chile-0603", station: "MAJO", start: "2020-06-03T07:50:00", end: "2020-06-03T09:20:00", speed: Gb1 * 22 },
  { name: "amami-0613", station: "MAJO", start: "2020-06-13T15:51:00", end: "2020-06-13T16:35:00", speed: Ab1 * 16 },
  { name: "kermadec-0618", station: "GUMO", start: "2020-06-18T12:55:00", end: "2020-06-18T14:00:00", speed: Bb1 * 21 },
  { name: "oaxaca-0623", station: "MAJO", start: "2020-06-23T15:38:00", end: "2020-06-23T16:55:00", speed: Bb1 * 21 },
  { name: "alaska-0722", station: "MAJO", start: "2020-07-22T06:18:00", end: "2020-07-22T07:20:00", speed: Ab1 * 20 },
];

const FETCH = join(COMMON, "seismic");
const missing = quakes.filter(({ name }) => !existsSync(join(ASSETS, "quake", name + ".wav")));
if (missing.length > 0) {
  mkdirSync(join(ASSETS, "quake"), { recursive: true });
  if (!existsSync(join(FETCH, "node_modules"))) execFileSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: FETCH, stdio: "inherit" });
}
for (const { name, station, start, end, speed } of missing) {
  const record = ["--net", "IU", "--sta", station, "--loc", "00", "--cha", "BHZ", "--start", start, "--end", end];
  execFileSync("node", ["fetch.ts", ...record, "--speed", String(speed), "--out", join(ASSETS, "quake", name + ".wav")], { cwd: FETCH, stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
}
