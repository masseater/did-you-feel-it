import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Report } from "../common/src/check.ts";

export type Score = { title: string; bpm: number; durationSec: number };

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SONGS = process.env["SONGS"] ?? join(ROOT, "tracks");

export const OUT = join(ROOT, "release");

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

export const folderOf = (track: number): string => join(SONGS, String(track).padStart(2, "0"), "out");

export const scoreOf = (track: number): Score => {
  const folder = folderOf(track);
  const report = readJson<Pick<Report, "pass">>(join(folder, "report.json"));
  if (!report.pass) throw new Error(String(track) + "曲目の report.json に不合格の項目があります");
  return readJson<Score>(join(folder, "events.json"));
};

export const fileName = (place: number, title: string): string => String(place).padStart(2, "0") + " " + title.replaceAll("/", "-");
