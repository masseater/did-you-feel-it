import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { db, eq, fade, hz, lengthOf, loudness, readWav, rmsDb, scale, seconds, slice, writeWav, type Stereo } from "../../../common/src/index.ts";
import { BPM } from "./plan.ts";
import { ASSETS } from "./sources.ts";
import { stretch } from "./voice.ts";

export type Quote = { track: number; title: string; sec: number; unit: number; pitches: number[]; bpm: number };

type Asked = { sec: number; midi?: number; tag?: string };
type Score = { title: string; bpm: number; parts: Record<string, { events: Asked[] }> };

export const QUOTE_LEAD_SEC = 0.1;
const LIST = ASSETS + "quotes/quotes.json";
const LOUD = -20;
const PLACES = [0, 2, 5, 6] as const;

export const quoteFile = (track: number): string => ASSETS + "quotes/" + String(track).padStart(2, "0") + ".flac";
export const quoted = (): Quote[] => (existsSync(LIST) ? (JSON.parse(readFileSync(LIST, "utf8")) as Quote[]) : []);

const groupsOf = (score: Score): Asked[][] =>
  Object.values(score.parts)
    .flatMap(({ events }) => events)
    .filter((event) => event.tag === "ask" && event.midi !== undefined)
    .toSorted((first, second) => first.sec - second.sec)
    .reduce<Asked[][]>((groups, event) => {
      const last = groups.at(-1);
      if (last !== undefined && event.sec - last.at(-1)!.sec < 1.2) last.push(event);
      else groups.push([event]);
      return groups;
    }, [])
    .filter((group) => group.length === 4);

const pieceOf = (path: string, fromSec: number, lengthSec: number, folder: string): Stereo => {
  const out = join(folder, "piece.wav");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, fromSec)), "-t", String(lengthSec), "-i", path, "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", out]);
  return readWav(out);
};

const standsOut = (path: string, group: readonly Asked[], folder: string): number => {
  const asked = (group[3]!.sec - group[0]!.sec) * 1.4;
  const piece = pieceOf(path, group[0]!.sec - 0.5, asked * 2.5 + 1, folder);
  const around = Math.min(rmsDb(piece, 0, seconds(0.44)), rmsDb(piece, seconds(0.5 + asked * 2), seconds(0.5 + asked * 2 + 0.4)));
  return rmsDb(piece, seconds(0.5), seconds(0.5 + asked)) - around;
};

if (import.meta.main) {
  const album = process.argv[2] ?? fileURLToPath(new URL("../../../", import.meta.url));
  mkdirSync(ASSETS + "quotes", { recursive: true });
  const folder = mkdtempSync(join(tmpdir(), "quotes-"));
  const list: Quote[] = [];
  for (let track = 1; track <= 11; track += 1) {
    const out = join(album, "tracks", String(track).padStart(2, "0"), "out");
    const audio = ["master.wav", "draft.mp3"].map((name) => join(out, name)).find((path) => existsSync(path));
    if (audio === undefined || !existsSync(join(out, "events.json"))) continue;
    const score = JSON.parse(readFileSync(join(out, "events.json"), "utf8")) as Score;
    const groups = groupsOf(score);
    const last = groups.at(-1);
    if (last === undefined) {
      console.log(String(track).padStart(2, "0"), score.title, "問いの印がない");
      continue;
    }
    const clear = groups.map((group) => ({ group, contrast: standsOut(audio, group, folder) }));
    const chosen = clear.at(-1)!.contrast > 6 ? clear.at(-1)! : clear.reduce((best, item) => (item.contrast > best.contrast ? item : best));
    const sec = chosen.group[0]!.sec;
    const step = 60 / score.bpm / 4;
    const unit = Math.round((chosen.group[3]!.sec - sec) / (PLACES[3] * step));
    const pitches = chosen.group.map((event) => event.midi!);
    const factor = score.bpm / BPM;
    const wanted = Math.min(2.62, (10 * unit + 6) * step * factor) + QUOTE_LEAD_SEC;
    const source = pieceOf(audio, sec - QUOTE_LEAD_SEC / factor, wanted / factor + 0.2, folder);
    const timed = Math.abs(factor - 1) < 0.001 ? source : stretch(source, factor);
    const cut = eq(slice(timed, 0, Math.min(lengthOf(timed), seconds(wanted))), [{ kind: "lowCut", hz: hz(Math.min(...pitches)) * 0.6, slope: 24 }]);
    const shaped = fade(cut, 0.08, 0.75);
    const asked = slice(shaped, seconds(QUOTE_LEAD_SEC), seconds(QUOTE_LEAD_SEC + 8 * unit * step * factor));
    const levelled = scale(shaped, db(LOUD - loudness(asked).integrated));
    writeWav(join(folder, "done.wav"), levelled, 24);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(folder, "done.wav"), "-c:a", "flac", "-compression_level", "8", "-sample_fmt", "s32", quoteFile(track)]);
    list.push({ track, title: score.title, sec, unit, pitches, bpm: score.bpm });
    console.log(String(track).padStart(2, "0"), score.title, sec.toFixed(2) + " 秒", "周りより " + chosen.contrast.toFixed(1) + " dB", "速さ 1/" + String(unit), pitches.map((value) => value.toFixed(1)).join(" "), "伸び " + factor.toFixed(4));
  }
  rmSync(folder, { recursive: true });
  writeFileSync(LIST, JSON.stringify(list, undefined, 2) + "\n");
}
