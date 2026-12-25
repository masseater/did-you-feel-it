import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { flags } from "../../trailer/build/rig.ts";
import { find, idOf, pack, readSong, SHARED } from "../../trailer/build/score.ts";
import { tapeOf } from "../../trailer/build/tape.ts";
import { barOf, cardOf, dropsOf, listedBar, seamOf, turnOf, waitsOf } from "./cards.ts";
import { saidOf } from "./said.ts";

const { text, number, on, rest } = flags(process.argv.slice(2));
const here = resolve(import.meta.dirname, "..");
const local = text("songs", "");
const out = resolve(text("out", here + "/dist/songs"));
const kbps = number("kbps", 256);
const mute = on("mute");
const wanted = rest.length ? rest.map(Number) : Array.from({ length: 12 }, (_, index) => index + 1);

mkdirSync(out, { recursive: true });
for (const track of wanted) {
  const id = idOf(track);
  const song = readSong(track, local || undefined);
  const folders = [...(local ? [local + "/" + id] : []), SHARED + "/tracks/" + id + "/out"];
  const source = find(SHARED + "/release/wav/" + id + " " + song.title.replaceAll("/", "-") + ".wav", ...["master.wav", "draft.mp3"].flatMap((name) => folders.map((folder) => folder + "/" + name)));
  const bar = barOf(song);
  const listed = listedBar(song, track);
  const [knock, drop] = dropsOf(song).find(([, sec]) => sec > (listed - 0.5) * bar) ?? [listed * bar, listed * bar];
  const seam = seamOf(song, listed);
  const data = pack(source, 1400, [{ head: { track, title: song.title, bpm: song.bpm, step: bar / 16, from: (listed - 1) * bar, knock, drop, end: drop + 4 * bar, until: song.durationSec, wait: 0 }, parts: Object.fromEntries(Object.entries(song.parts).map(([name, part]) => [name, part.events])) }], {
    sections: song.sections.map(({ bar, bars }) => [bar, bars]),
    waits: waitsOf(song),
    said: saidOf(song, track),
    seam,
    turn: turnOf(song),
  });
  const seconds = (JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0)).toString()) as { seconds: number }).seconds;
  const card = cardOf(song, track, seconds, 0);
  const file = out + "/" + card.slug;
  const tape = mute ? undefined : await tapeOf(source, file + ".mp3", { kbps, at: card.cut + 1 });
  writeFileSync(file + ".data.json", JSON.stringify({ data: data.toString("base64") }));
  writeFileSync(out + "/" + id + ".card.json", JSON.stringify({ ...card, mark: tape?.mark ?? 0 }));
  console.log(id, song.title, source, (data.length / 1e3).toFixed(0) + " kB", tape ? (statSync(file + ".mp3").size / 1e6).toFixed(1) + " MB, late " + Object.values(tape.late).map((late) => late.toFixed(2)).join("/") + " ms, peak " + tape.peak.toFixed(2) + ", mark " + tape.mark.toFixed(3) : "", "bar " + listed, "seam " + seam + "/" + turnOf(song), [card.from, card.arrive, card.cut, drop].map((sec) => sec.toFixed(2)).join(" "));
}
