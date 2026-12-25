import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { LEAD } from "../../mv/src/player/lead.ts";
import { launch } from "./rig.ts";

const RATE = 44100;
const TAIL = 0.4;
const DELAY = 576 + 529;
const LOUD = 0.05;
const LONG = 1.2;

export type Tape = { key: string; mark: number; seconds: number; peak: number; late: Record<string, number> };

const ffmpeg = (args: string[]) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { maxBuffer: 2 ** 31 - 1 });
  if (run.status !== 0) throw new Error("ffmpeg " + (run.stderr?.toString() || run.error?.message));
  return run.stdout;
};

const heard = (file: string, before: string[] = [], channels = 1) => {
  const raw = ffmpeg([...before, "-i", file, "-f", "f32le", "-ac", String(channels), "-ar", String(RATE), "-"]);
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
};

const loudest = (file: string) => 20 * Math.log10(heard(file, [], 2).reduce((most, value) => Math.max(most, Math.abs(value)), 1e-9));

const plain = (file: string, kbps: number) => {
  const bytes = readFileSync(file);
  if (bytes.indexOf("Info") !== 36) throw new Error("no Info frame in " + file);
  bytes.writeUInt32BE(bytes.length - Math.round(((144000 * kbps) / RATE) * 1.45), 48);
  writeFileSync(file, bytes.fill(0, 156, 192));
};

const encode = (source: string, out: string, kbps: number, pad: number, gain: number) => {
  const chain = ["aresample=" + RATE + ":filter_size=64:phase_shift=12:cutoff=0.97", "volume=" + gain.toFixed(3) + "dB", "adelay=" + (Math.round(LEAD * RATE) - DELAY) + "S:all=1", "apad=pad_dur=" + (TAIL + pad)];
  ffmpeg(["-i", source, "-map_metadata", "-1", "-af", chain.join(), "-ar", String(RATE), "-ac", "2", "-c:a", "libmp3lame", "-b:a", kbps + "k", "-compression_level", "0", "-id3v2_version", "0", out]);
  plain(out, kbps);
  return loudest(out);
};

const lateness = (source: Float32Array, played: Float32Array, at: number) => {
  const [from, long, shift] = [Math.round(at * RATE), Math.round(LONG * RATE), Math.round(LEAD * RATE)];
  let best = { score: -Infinity, lag: 0 };
  for (let lag = -2600; lag <= 2600; lag++) {
    let score = 0;
    for (let index = 0; index < long; index += 3) score += source[from + index]! * played[from + shift + lag + index]!;
    if (score > best.score) best = { score, lag };
  }
  return (best.lag / RATE) * 1000;
};

const inChromium = async (file: string, seconds: number) => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent("<body></body>");
    const coded = await page.evaluate(
      async ([coded, rate, seconds]) => {
        const bytes = Uint8Array.from(atob(coded), (char) => char.charCodeAt(0));
        const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes.buffer);
        const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
        const part = new Uint8Array(left.slice(0, Math.ceil(seconds * rate)).map((value, index) => (value + right[index]!) / 2).buffer);
        let text = "";
        for (let at = 0; at < part.length; at += 0x8000) text += String.fromCharCode(...part.subarray(at, at + 0x8000));
        return btoa(text);
      },
      [readFileSync(file).toString("base64"), RATE, seconds] as const,
    );
    const raw = Buffer.from(coded, "base64");
    return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  } finally {
    await browser.close();
  }
};

export const tapeOf = async (source: string, out: string, options: { kbps?: number; at?: number; pad?: number } = {}): Promise<Tape> => {
  const { kbps = 256, at = 20, pad = 0 } = options;
  const card = out.replace(/\.mp3$/, "") + ".json";
  const key = createHash("sha256").update(readFileSync(source)).update(JSON.stringify([RATE, TAIL, LEAD, LOUD, kbps, at, ...(pad ? [pad] : [])])).digest("hex");
  if (existsSync(card) && existsSync(out)) {
    const known = JSON.parse(readFileSync(card, "utf8")) as Tape;
    if (known.key === key) return known;
  }
  mkdirSync(dirname(out), { recursive: true });
  let gain = 0;
  let peak = encode(source, out, kbps, pad, gain);
  while (peak > -0.1) peak = encode(source, out, kbps, pad, (gain -= peak + 0.2));
  const first = heard(source);
  const played = await inChromium(out, at + LONG + LEAD + 1);
  const late = { chromium: lateness(first, played, at), ffmpeg: lateness(first, heard(out), at), untrimmed: lateness(first, heard(out, ["-flags2", "+skip_manual"]), at) };
  if (Math.max(...Object.values(late).map(Math.abs)) > 3) throw new Error(out + " does not start where its source starts: " + JSON.stringify(late));
  const tape = { key, mark: played.findIndex((value) => Math.abs(value) > LOUD) / RATE, seconds: first.length / RATE, peak, late };
  writeFileSync(card, JSON.stringify(tape));
  return tape;
};
