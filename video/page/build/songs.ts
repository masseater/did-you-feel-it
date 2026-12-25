import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { flags } from "../../trailer/build/rig.ts";
import { find, idOf, pack, readSong, SHARED } from "../../trailer/build/score.ts";
import { tapeOf } from "../../trailer/build/tape.ts";
import { SONGS } from "../src/songs.ts";
import { saidOf } from "./said.ts";

const { text, number, on, rest } = flags(process.argv.slice(2));
const here = resolve(import.meta.dirname, "..");
const local = text("songs", "");
const out = resolve(text("out", here + "/dist/songs"));
const kbps = number("kbps", 256);
const mute = on("mute");
const wanted = rest.length ? rest.map(Number) : SONGS.map((_, index) => index + 1);

mkdirSync(out, { recursive: true });
for (const track of wanted) {
  const { slug, hear } = SONGS[track - 1]!;
  const id = idOf(track);
  const song = readSong(track, local || undefined);
  const folders = [...(local ? [local + "/" + id] : []), SHARED + "/tracks/" + id + "/out"];
  const source = find(...["master.wav", "draft.mp3"].flatMap((name) => folders.map((folder) => folder + "/" + name)));
  const step = 15 / song.bpm;
  const hits = ["kick", "snare", "impact"].flatMap((part) => song.parts[part]?.events ?? []).map((event) => event.sec);
  const waits = (song.parts["knock"]?.events ?? []).map(({ sec }) => {
    const next = Math.min(...hits.filter((hit) => hit > sec - 0.02 && hit < sec + 18 * step));
    return [sec, Number.isFinite(next) ? next : sec];
  });
  const starts = song.sections.map(({ bar }) => bar * 16 * step).filter((sec) => sec > (hear + 0.5) * 16 * step);
  const drop = waits.find(([, sec]) => starts.some((start) => Math.abs(start - sec!) < 0.03))?.[1] ?? starts[0]!;
  const data = pack(source, 1400, [{ head: { track, title: song.title, bpm: song.bpm, step, from: hear * 16 * step, knock: waits.find((wait) => wait[1] === drop)?.[0] ?? drop, drop, end: drop + 64 * step, until: song.durationSec, wait: 0 }, parts: Object.fromEntries(Object.entries(song.parts).map(([name, part]) => [name, part.events])) }], {
    sections: song.sections.map(({ bar, bars }) => [bar, bars]),
    waits,
    said: saidOf(song, track),
  });
  const tape = mute ? undefined : await tapeOf(source, out + "/" + slug + ".mp3", { kbps, at: hear * 16 * step + 20 });
  writeFileSync(out + "/" + slug + ".data.json", JSON.stringify({ mark: tape?.mark ?? 0, data: data.toString("base64") }));
  console.log(id, song.title, source, (data.length / 1e3).toFixed(0) + " kB", tape ? (statSync(out + "/" + slug + ".mp3").size / 1e6).toFixed(1) + " MB, late " + Object.values(tape.late).map((late) => late.toFixed(2)).join("/") + " ms, peak " + tape.peak.toFixed(2) : "", "drop " + drop.toFixed(2), "waits " + waits.map((wait) => wait.map((sec) => sec!.toFixed(2)).join(">")).join(" "));
}
