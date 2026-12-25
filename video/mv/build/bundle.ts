import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { LEAD } from "../src/player/lead.ts";
import { data, flags, HOME, launch, pack, songFile } from "./rig.ts";

const RATE = 44100;
const TAIL = 0.4;
const DELAY = 576 + 529;
const LOUD = 0.05;
const PIECE = 2 ** 20;
const SLOT = '<script type="module" src="./src/player/main.ts"></script>';
const TAPE = ' data-song="dist/song.mp3"';

const { text, number, on } = flags(process.argv.slice(2));
const song = resolve(text("song", "") || songFile("master.wav", "master.mp3"));
const against = resolve(text("against", "") || songFile("master.mp3", "master.wav"));
const out = resolve(text("out", HOME + "dist"));
const kbps = number("kbps", 256);
const again = on("again");
const only = on("song-only");
const tape = HOME + "dist/song.mp3";
const card = HOME + "dist/song.json";

const ffmpeg = (args: string[]) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 2 ** 30 });
  if (run.status !== 0) throw new Error("ffmpeg " + (run.stderr?.toString() || run.error?.message));
  return run.stdout;
};

const heard = (file: string, before: string[] = [], channels = 1) => {
  const raw = ffmpeg([...before, "-i", file, "-f", "f32le", "-ac", String(channels), "-ar", String(RATE), "-"]);
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
};

const loudest = (file: string) => 20 * Math.log10(heard(file, [], 2).reduce((most, value) => Math.max(most, Math.abs(value)), 1e-9));

const plain = (file: string) => {
  const bytes = readFileSync(file);
  if (bytes.indexOf("Info") !== 36) throw new Error("no Info frame in " + file);
  const frame = (144000 * kbps) / RATE;
  bytes.writeUInt32BE(bytes.length - Math.round(frame * 1.45), 48);
  writeFileSync(file, bytes.fill(0, 156, 192));
};

const encode = (gain: number) => {
  const chain = ["aresample=" + RATE + ":filter_size=64:phase_shift=12:cutoff=0.97", "volume=" + gain.toFixed(3) + "dB", "adelay=" + (Math.round(LEAD * RATE) - DELAY) + "S:all=1", "apad=pad_dur=" + TAIL];
  ffmpeg(["-i", song, "-map_metadata", "-1", "-af", chain.join(), "-ar", String(RATE), "-ac", "2", "-c:a", "libmp3lame", "-b:a", kbps + "k", "-compression_level", "0", "-id3v2_version", "0", tape]);
  plain(tape);
  return loudest(tape);
};

const offset = (first: Float32Array, second: Float32Array) => {
  const [from, long, shift] = [Math.round(20 * RATE), Math.round(1.2 * RATE), Math.round(LEAD * RATE)];
  let best = { score: -Infinity, lag: 0 };
  for (let lag = -2600; lag <= 2600; lag++) {
    let score = 0;
    for (let index = 0; index < long; index += 3) score += first[from + index]! * second[from + shift + lag + index]!;
    if (score > best.score) best = { score, lag };
  }
  return (best.lag / RATE) * 1000;
};

const inChromium = async (file: string) => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent("<body></body>");
    const coded = await page.evaluate(
      async ([coded, rate]) => {
        const bytes = Uint8Array.from(atob(coded), (char) => char.charCodeAt(0));
        const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
        const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
        const part = new Uint8Array(left.slice(0, 24 * rate).map((value, index) => (value + right[index]!) / 2).buffer);
        let text = "";
        for (let at = 0; at < part.length; at += 0x8000) text += String.fromCharCode(...part.subarray(at, at + 0x8000));
        return btoa(text);
      },
      [readFileSync(file).toString("base64"), RATE] as const,
    );
    const raw = Buffer.from(coded, "base64");
    return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  } finally {
    await browser.close();
  }
};

const voice = async () => {
  const key = createHash("sha256").update(readFileSync(song)).update([RATE, TAIL, LEAD, LOUD, kbps, encode, plain].join()).digest("hex");
  const known = !again && existsSync(card) && existsSync(tape) ? (JSON.parse(readFileSync(card, "utf8")) as { key: string; mark: number }) : undefined;
  if (known?.key === key) return known.mark;
  let gain = 0;
  let peak = encode(gain);
  while (peak > -0.1) peak = encode((gain -= peak + 0.2));
  const source = heard(against);
  const played = await inChromium(tape);
  const mark = played.findIndex((value) => Math.abs(value) > LOUD) / RATE;
  const off = { chromium: offset(source, played), ffmpeg: offset(source, heard(tape)), untrimmed: offset(source, heard(tape, ["-flags2", "+skip_manual"])) };
  console.log("song  " + song + " at " + kbps + " kbps with " + LEAD + " s of silence before it, peak " + peak.toFixed(2) + " dBFS");
  console.log("      starts " + off.chromium.toFixed(2) + " ms late in Chromium, " + off.ffmpeg.toFixed(2) + " ms in ffmpeg, " + off.untrimmed.toFixed(2) + " ms where gapless tags are ignored, against " + against);
  if (Math.max(...Object.values(off).map(Math.abs)) > 3) throw new Error("the song does not start where its source starts");
  if (Math.abs(mark - LEAD) > 0.02) throw new Error("the first hit is not where the page looks for it");
  writeFileSync(card, JSON.stringify({ key, mark, off, peak }));
  return mark;
};

const held = (name: string, coded: string) => {
  const parts: string[] = [];
  for (let at = 0; at < coded.length; at += PIECE) parts.push('<script type="text/plain" data-name="' + name + '">' + coded.slice(at, at + PIECE) + "</script>");
  return parts.join("\n");
};

const write = (file: string, html: string, limit: number) => {
  writeFileSync(file, html);
  const size = Buffer.byteLength(html);
  console.log("page  " + file + " " + (size / 1e6).toFixed(2) + " MB");
  if (size > limit) throw new Error(file + " is over " + limit / 1e6 + " MB");
};

mkdirSync(HOME + "dist", { recursive: true });
const mark = await voice();
if (!only) {
  const { code } = await pack("src/player/main.ts", { small: true });
  const page = readFileSync(HOME + "index.html", "utf8");
  for (const part of [SLOT, TAPE]) if (!page.includes(part)) throw new Error("index.html lacks " + part);
  const film = [held("song.bin", data("song.bin")), held("clips.bin", data("clips.bin")), "<script>" + code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--") + "</script>"];
  mkdirSync(out + "/page", { recursive: true });
  write(out + "/mv.html", page.replace(TAPE, ' data-mark="' + mark + '"').replace(SLOT, () => [...film, held("song.mp3", readFileSync(tape).toString("base64"))].join("\n")), 15e6);
  write(out + "/page/index.html", page.replace(TAPE, ' data-song="song.mp3" data-mark="' + mark + '"').replace(SLOT, () => film.join("\n")), 15e6);
  copyFileSync(tape, out + "/page/song.mp3");
  console.log("      " + (code.length / 1e3).toFixed(0) + " kB of it is code, " + out + "/page/song.mp3 " + (readFileSync(tape).length / 1e6).toFixed(2) + " MB");
}
