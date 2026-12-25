import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db, sample, SR, type Stereo } from "../../../common/src/index.ts";

export const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));

export type Entry = {
  key: string;
  at: number;
  length: number;
  midi?: number;
  cents?: number;
  rmsDb?: number;
  spread?: number;
  db?: number;
  fresh?: boolean;
  vowel?: string;
  singer?: number;
};

export type BankName =
  | "kick"
  | "snare"
  | "hat"
  | "hats"
  | "ride"
  | "crash"
  | "tom"
  | "perc"
  | "pizz"
  | "arco"
  | "thumps"
  | "zither"
  | "women";

const tables = new Map<BankName, Map<string, Entry>>();
const pieces = new Map<string, Stereo>();

export const entriesOf = (name: BankName): Map<string, Entry> => {
  const known = tables.get(name);
  if (known !== undefined) return known;
  const list = JSON.parse(readFileSync(ASSETS + name + ".json", "utf8")) as Entry[];
  const table = new Map(list.map((entry) => [entry.key, entry]));
  tables.set(name, table);
  return table;
};

export const cut = (name: BankName, key: string): Stereo => {
  const id = name + ":" + key;
  const known = pieces.get(id);
  if (known !== undefined) return known;
  const entry = entriesOf(name).get(key);
  if (entry === undefined) throw new Error("録音がありません: " + id);
  const whole = sample(ASSETS + name + ".flac");
  const piece = {
    left: whole.left.slice(entry.at, entry.at + entry.length),
    right: whole.right.slice(entry.at, entry.at + entry.length),
  };
  pieces.set(id, piece);
  return piece;
};

export const loudestRms = (audio: Stereo, windowSec: number, withinSec = 0.4): number => {
  const size = Math.round(windowSec * SR);
  const end = Math.min(audio.left.length, Math.round(withinSec * SR));
  let total = 0;
  let best = 1e-9;
  for (let index = 0; index < end; index += 1) {
    total += audio.left[index]! ** 2 + audio.right[index]! ** 2;
    if (index >= size) total -= audio.left[index - size]! ** 2 + audio.right[index - size]! ** 2;
    if (total > best) best = total;
  }
  return Math.sqrt(best / (2 * size));
};

const levels = new Map<string, number>();

export const levelGain = (name: BankName, key: string, targetDb: number, windowSec = 0.012): number => {
  const id = name + ":" + key + ":" + String(windowSec);
  let level = levels.get(id);
  if (level === undefined) {
    level = loudestRms(cut(name, key), windowSec);
    levels.set(id, level);
  }
  return db(targetDb) / level;
};
