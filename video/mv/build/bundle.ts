import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { LEAD } from "../src/player/lead.ts";
import { data, flags, launch, pack, ROOT } from "./rig.ts";

const RATE = 44100;
const TAIL = 0.4;
const LIMIT = 15e6;
const PIECE = 2 ** 20;

const { text, number, on } = flags(process.argv.slice(2));
const source = resolve(text("song", existsSync(ROOT + "../song/master.wav") ? ROOT + "../song/master.wav" : ROOT + "../song/master.mp3"));
const out = resolve(text("out", ROOT + "mv/dist/thirty-a-second.html"));
const kbps = number("kbps", 256);
const again = on("again");
const only = on("song-only");
const tape = ROOT + "mv/dist/song.mp3";
const card = ROOT + "mv/dist/song.json";

const ffmpeg = (args: string[]) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 2 ** 30 });
  if (run.status !== 0) throw new Error("ffmpeg " + (run.stderr?.toString() || run.error?.message));
  return run.stdout;
};

const loudest = (file: string) => {
  const raw = ffmpeg(["-i", file, "-f", "f32le", "-ar", String(RATE), "-"]);
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  return 20 * Math.log10(samples.reduce((most, value) => Math.max(most, Math.abs(value)), 1e-9));
};

const encode = (gain: number) => {
  const chain = ["aresample=" + RATE + ":filter_size=64:phase_shift=12:cutoff=0.97", "volume=" + gain.toFixed(3) + "dB", "adelay=" + Math.round(LEAD * RATE) + "S:all=1", "apad=pad_dur=" + TAIL];
  ffmpeg(["-i", source, "-map_metadata", "-1", "-af", chain.join(), "-ar", String(RATE), "-ac", "2", "-c:a", "libmp3lame", "-b:a", kbps + "k", "-compression_level", "0", "-id3v2_version", "0", tape]);
  return loudest(tape);
};

const align = async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent("<body></body>");
    return await page.evaluate(
      async ([a, b, rate, lead]) => {
        const heard = async (coded: string) => {
          const bytes = Uint8Array.from(atob(coded), (char) => char.charCodeAt(0));
          const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
          const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
          return left.map((value, index) => value + right[index]!);
        };
        const [first, second] = [await heard(a), await heard(b)];
        const [from, long, shift] = [Math.round(20 * rate), Math.round(1.2 * rate), Math.round(lead * rate)];
        let best = { score: -Infinity, lag: 0 };
        for (let lag = -2400; lag <= 2400; lag++) {
          let score = 0;
          for (let index = 0; index < long; index += 3) score += first[from + index]! * second[from + shift + lag + index]!;
          if (score > best.score) best = { score, lag };
        }
        return { off: (best.lag / rate) * 1000, source: first.length / rate, song: second.length / rate };
      },
      [readFileSync(source).toString("base64"), readFileSync(tape).toString("base64"), RATE, LEAD] as const,
    );
  } finally {
    await browser.close();
  }
};

const voice = async () => {
  const key = createHash("sha256").update(readFileSync(source)).update([RATE, TAIL, LEAD, kbps].join()).digest("hex");
  if (!again && existsSync(card) && existsSync(tape) && JSON.parse(readFileSync(card, "utf8")).key === key) return;
  let peak = encode(0);
  if (peak > -0.05) peak = encode(-peak - 0.15);
  const { off, song, source: long } = await align();
  console.log("song  " + source);
  console.log("      " + kbps + " kbps, peak " + peak.toFixed(2) + " dBFS, " + song.toFixed(3) + " s with " + LEAD + " s of lead-in, source " + long.toFixed(3) + " s");
  console.log("      starts " + off.toFixed(2) + " ms away from the source in Chromium");
  if (Math.abs(off) > 3) throw new Error("the song starts " + off.toFixed(2) + " ms away from its source");
  writeFileSync(card, JSON.stringify({ key, off, peak }));
};

const held = (name: string, coded: string) => {
  const parts: string[] = [];
  for (let at = 0; at < coded.length; at += PIECE) parts.push('<script type="text/plain" data-name="' + name + '">' + coded.slice(at, at + PIECE) + "</script>");
  return parts.join("\n");
};

mkdirSync(ROOT + "mv/dist", { recursive: true });
mkdirSync(dirname(out), { recursive: true });
await voice();
if (!only) {
  const { code } = await pack("mv/src/player/main.ts", { small: true });
  const page = readFileSync(ROOT + "mv/index.html", "utf8");
  const slot = '<script type="module" src="./src/player/main.ts"></script>';
  if (!page.includes(slot)) throw new Error("mv/index.html has no script to replace");
  const script = "<script>" + code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--") + "</script>";
  const html = page.replace(slot, () => [held("song.bin", data("song.bin")), held("clips.bin", data("clips.bin")), script, held("song.mp3", readFileSync(tape).toString("base64"))].join("\n"));
  writeFileSync(out, html);
  const size = Buffer.byteLength(html);
  console.log("page  " + out);
  console.log("      " + (size / 1e6).toFixed(2) + " MB, code " + (code.length / 1e3).toFixed(0) + " kB");
  if (size > LIMIT) throw new Error("the page is over " + LIMIT / 1e6 + " MB");
}
