import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { heard, pack, readSong, type Event, type RowSource } from "./score.ts";
import { sungOf, wordsOf, type Note, type Sung } from "./words.ts";

type Cut = { at: number; from: number; to: number };
type Edit = {
  durationSec: number;
  rows: Array<{ track: number; title: string; bpm: number; wait: number; start: number; knock: number | null; drop: number; end: number; cuts: Cut[] }>;
  extras: Array<{ kind: string; at: number; until: number; words?: number[]; written?: number }>;
};

const { values } = parseArgs({ options: { edit: { type: "string" }, sound: { type: "string" }, songs: { type: "string" }, out: { type: "string" } } });
const here = resolve(import.meta.dirname, "..");
const edit = JSON.parse(readFileSync(values.edit ?? here + "/edit.json", "utf8")) as Edit;
const audio = heard(values.sound);
const out = resolve(values.out ?? here + "/data/trailer.bin");

const EDGE = 0.004;

const notes: Note[] = [];
const chorus: Sung[] = [];
const rows = edit.rows.map((row, index): RowSource => {
  const song = readSong(row.track, values.songs);
  const cuts = row.cuts.toSorted((a, b) => a.at - b.at);
  const parts: Record<string, Event[]> = {};
  for (const [name, part] of Object.entries(song.parts)) {
    const events = cuts.flatMap((cut, place) => {
      const next = cuts[place + 1]?.at ?? Infinity;
      return part.events.map((event) => ({ ...event, sec: event.sec - cut.from + cut.at })).filter((event) => event.sec >= cut.at - EDGE && event.sec < cut.at + cut.to - cut.from && event.sec < next - EDGE / 8);
    });
    if (events.length) parts[name] = events.toSorted((a, b) => a.sec - b.sec);
  }
  const place = (sec: number) => {
    const cut = cuts.find((one) => sec >= one.from - EDGE && sec < one.to - EDGE);
    return cut && sec - cut.from + cut.at;
  };
  const note = wordsOf(row.track, { parts, from: row.start, knock: row.knock ?? row.drop, to: row.drop, place, step: 15 / row.bpm });
  if (note) notes.push(note);
  const sung = sungOf(song, row.track);
  const begun = sung && place(sung.words[0]![1]);
  if (begun !== undefined) {
    const later = begun - sung!.words[0]![1];
    chorus.push({ track: row.track, words: sung!.words.map(([text, sec]) => [text, sec + later]), until: sung!.until + later });
  }
  return {
    head: { track: row.track, title: row.title, bpm: row.bpm, step: 15 / row.bpm, from: row.start, knock: row.knock ?? row.drop, drop: row.drop, end: row.end, until: edit.rows[index + 1]?.start ?? edit.durationSec, wait: row.wait },
    parts,
  };
});
const data = pack(audio, 960, rows, { extras: edit.extras, notes, sung: chorus });
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, data);
console.log(out, (data.length / 1e3).toFixed(0) + " kB", rows.map((row) => row.head["track"] + ":" + row.head["wait"] + "/" + Object.values(row.parts).flat().length).join(" "));
for (const note of [...notes, ...chorus]) console.log(note.track, note.words.map(([text, sec]) => text + "@" + sec.toFixed(2)).join(" "));
