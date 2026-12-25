import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { grid } from "./form.ts";
import { lines, type Line, type Singing, type Sung } from "./melody.ts";
import { ASSETS, download, SOURCES } from "./source.ts";
import { Singer, type SungNote } from "./voice/diffsinger.ts";

const CHIAKI = "https://huggingface.co/chiakic/chiaki-diffsinger/resolve/v1.8.3/Chiaki.zip";
const CHIAKI_SHA256 = "2fe632a2b28c7151422da4b1c9d706477717b1d86bbd69615d5c3c33ad6540b3";
const OUT = join(ASSETS, "voice");

const singerFolder = (): string => {
  const folder = process.env.CHIAKI ?? join(SOURCES, "chiaki/Chiaki");
  if (existsSync(join(folder, "dsconfig.yaml"))) return folder;
  if (process.env.CHIAKI !== undefined) throw new Error("CHIAKI の場所に CHiAKi v1.8.3 がありません: " + folder);
  const zip = download(CHIAKI, join(SOURCES, "Chiaki.zip"));
  const sum = createHash("sha256").update(readFileSync(zip)).digest("hex");
  if (sum !== CHIAKI_SHA256) throw new Error("Chiaki.zip の中身が違います: " + sum);
  execFileSync("unzip", ["-qo", zip, "-d", join(SOURCES, "chiaki")]);
  rmSync(zip);
  return folder;
};

const ENGLISH: Record<string, string[]> = {
  And: ["en/ae", "en/n", "en/d"],
  ev: ["en/eh", "en/v"],
  ry: ["en/r", "en/iy"],
  day: ["en/d", "en/ey"],
  is: ["en/ih", "en/z"],
  was: ["en/w", "en/ah", "en/z"],
  Sun: ["en/s", "en/ah", "en/n"],
};

const SETTLE_DEPTH = 0.55;

const phonemes = (singer: Singer, sung: Sung): string[] | null => {
  if (sung.kind === "hold") return null;
  if (sung.kind === "rest") return ["SP"];
  if (sung.kind === "breath") return ["AP"];
  const english = ENGLISH[sung.text];
  if (english !== undefined) return english;
  if (sung.text.startsWith("っ") && sung.text.length > 1) {
    return ["cl", ...(phonemes(singer, { ...sung, text: sung.text.slice(1) }) ?? [])];
  }
  const found = singer.dict.get(sung.text);
  if (found === undefined) throw new Error("歌えない文字です: " + sung.text);
  return found;
};

const toSung = (singer: Singer, line: Line, singing: Singing): SungNote[] =>
  line.notes.map((note) => ({
    at: grid.sec(note.step),
    dur: grid.sec(note.len),
    midi: note.midi + (singing.shift ?? 0),
    ph: phonemes(singer, note),
    ...(note.settles ? { settle: SETTLE_DEPTH } : {}),
  }));

const keyOf = (line: Line, take: number): string =>
  createHash("sha256")
    .update(JSON.stringify([line.notes.map((note) => [note.step, note.len, note.midi, note.text, note.settles]), line.style, line.cast[take], take, SETTLE_DEPTH]))
    .digest("hex")
    .slice(0, 12);

const floatWav = (audio: Float32Array, rate: number): Buffer => {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + audio.length * 4, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(32, 34);
  head.write("data", 36);
  head.writeUInt32LE(audio.length * 4, 40);
  return Buffer.concat([head, Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength)]);
};

export type Take = { key: string; startSec: number; phones: Array<{ ph: string; at: number; dur: number }>; pitch: number[]; frameSec: number };

const { values, positionals } = parseArgs({ allowPositionals: true, options: { again: { type: "boolean", default: false }, share: { type: "string", default: "0/1" } } });
const [share = 0, shares = 1] = values.share.split("/").map(Number);
const wavOf = (name: string): string => join(OUT, name + ".wav");
const metaOf = (name: string): string => join(OUT, name + ".json");
const jobs = lines
  .filter((line) => positionals.length === 0 || positionals.some((name) => line.id.startsWith(name) || line.role === name))
  .flatMap((line) => line.cast.map((singing, take) => ({ line, take, singing, name: line.id + "-" + String(take), key: keyOf(line, take) })));
const sung = jobs.filter(({ name }) => existsSync(wavOf(name)) && existsSync(metaOf(name)));
const changed = sung.filter(({ name, key }) => (JSON.parse(readFileSync(metaOf(name), "utf8")) as Take).key !== key);
if (changed.length > 0 && !values.again) {
  throw new Error("音符か言葉が変わった行があります。いまのテイクを消して歌い直すなら --again を付けます: " + changed.map(({ name }) => name).join(" "));
}
const wanted = [...jobs.filter((job) => !sung.includes(job)), ...changed].filter((_, index) => index % shares === share);
if (wanted.length > 0) {
  mkdirSync(OUT, { recursive: true });
  const singer = new Singer(singerFolder(), Math.max(1, Math.floor(4 / shares)));
  for (const { line, take, singing, name, key } of wanted) {
    const started = performance.now();
    const made = await singer.sing(toSung(singer, line, singing), { ...line.style, ...singing.style });
    writeFileSync(wavOf(name), floatWav(made.audio, 44100));
    const record: Take = {
      key,
      startSec: made.startSec,
      phones: made.phones,
      pitch: [...made.midiCurve].map((value) => Number(value.toFixed(3))),
      frameSec: made.frameSec,
    };
    writeFileSync(metaOf(name), JSON.stringify(record));
    console.log(name + " " + ((performance.now() - started) / 1000).toFixed(1) + " s");
  }
}
