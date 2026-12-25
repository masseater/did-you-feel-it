import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const [out = resolve(import.meta.dirname, "../data/song.bin"), ...places] = process.argv.slice(2);
const tracks = [...places, resolve(import.meta.dirname, "../../../tracks/02"), "/mnt/project-files/album/tracks/02"];
const find = (path: string) => {
  const found = tracks.map((track) => track + "/" + path).find((one) => existsSync(one));
  if (!found) throw new Error(path);
  return found;
};
const audio = find("out/master.mp3");
const WAVE_RATE = 800;
const HIGH = 4800;

type Event = { sec: number; bar: number; step: number; vel: number; dur?: number; midi?: number; tag?: string };
type Part = { name: string; kind: string; stem: string; events: Event[] };
const song = JSON.parse(readFileSync(find("out/events.json"), "utf8")) as { bpm: number; durationSec: number; sections: Array<{ name: string; bar: number; bars: number; sec: number }>; parts: Part[] | Record<string, Part> };
const curves = JSON.parse(readFileSync(find("out/curves.json"), "utf8")) as { record: { songSec: number; recordSec: number; speed: number } };
const parts = Array.isArray(song.parts) ? song.parts : Object.entries(song.parts).map(([name, part]) => ({ ...part, name }));

const decode = (rate: number) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-i", audio, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  if (run.status) throw new Error(run.stderr.toString());
  return new Float32Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.byteLength / 4);
};

const smooth = (data: Float32Array, rate: number, cut: number, high: boolean) => {
  const w = (2 * Math.PI * cut) / rate;
  const result = Float64Array.from(data);
  for (const q of [0.5412, 1.3066]) {
    const alpha = Math.sin(w) / (2 * q);
    const c = Math.cos(w);
    const a0 = 1 + alpha;
    const b = high ? [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0] : [(1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0];
    const a = [(-2 * c) / a0, (1 - alpha) / a0];
    for (let pass = 0; pass < 2; pass++) {
      let x1 = 0;
      let x2 = 0;
      let y1 = 0;
      let y2 = 0;
      for (let index = 0; index < result.length; index++) {
        const at = pass === 0 ? index : result.length - 1 - index;
        const x = result[at]!;
        const y = b[0]! * x + b[1]! * x1 + b[2]! * x2 - a[0]! * y1 - a[1]! * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        result[at] = y;
      }
    }
  }
  return result;
};

const sound = decode(HIGH);
const low = smooth(sound, HIGH, 92, false);
const hop = HIGH / WAVE_RATE;
const count = Math.floor(low.length / hop);
const wave = new Float64Array(count);
for (let index = 0; index < count; index++) wave[index] = low[index * hop]!;
const peak = Array.from(wave, Math.abs).toSorted((a, b) => a - b)[Math.floor(count * 0.9985)]!;
const ground = Int8Array.from(wave, (value) => Math.round(Math.max(-1, Math.min(1, value / peak)) * 127));

const readFloat = (path: string) => {
  const bytes = readFileSync(path);
  let at = 12;
  while (bytes.toString("latin1", at, at + 4) !== "data") at += 8 + bytes.readUInt32LE(at + 4);
  const size = bytes.readUInt32LE(at + 4);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset + at + 8, bytes.byteOffset + at + 8 + size));
};
const scream = readFloat(find("assets/scream.wav"));
const top = scream.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
const record = Int8Array.from(scream, (value) => Math.round(Math.sign(value) * Math.sqrt(Math.abs(value) / top) * 127));

const bars = song.sections.at(-1)!.bar + song.sections.at(-1)!.bars;
const cells = bars * 8;
const overview = new Uint8Array(cells);
const loud = new Float64Array(cells);
for (let cell = 0; cell < cells; cell++) {
  const from = Math.floor((cell / cells) * sound.length);
  const to = Math.floor(((cell + 1) / cells) * sound.length);
  let sum = 0;
  for (let index = from; index < to; index++) sum += sound[index]! ** 2;
  loud[cell] = Math.sqrt(sum / (to - from));
}
const loudest = Math.max(...loud);
for (let cell = 0; cell < cells; cell++) overview[cell] = Math.round((loud[cell]! / loudest) * 255);

const tags = [...new Set(parts.flatMap((part) => part.events.map((event) => event.tag ?? "")))];
const head = {
  bpm: song.bpm,
  seconds: song.durationSec,
  sections: song.sections,
  bars,
  tags,
  waveRate: WAVE_RATE,
  record: { rate: 100, ...curves.record, count: record.length },
  parts: parts.map((part) => ({ name: part.name, count: part.events.length })),
  waveCount: ground.length,
  overviewCount: overview.length,
};
const events = parts.flatMap((part) => part.events);
const secs = Float32Array.from(events, (event) => event.sec);
const longs = Float32Array.from(events, (event) => event.dur ?? 0);
const vels = Uint8Array.from(events, (event) => Math.round((event.vel ?? 1) * 255));
const midis = Uint8Array.from(events, (event) => event.midi ?? 0);
const kinds = Uint8Array.from(events, (event) => tags.indexOf(event.tag ?? ""));
const text = Buffer.from(JSON.stringify(head));
const size = Buffer.alloc(4);
size.writeUInt32LE(text.length);
const pad = Buffer.alloc((4 - ((4 + text.length) % 4)) % 4);
const raw = (view: ArrayBufferView) => Buffer.from(view.buffer, view.byteOffset, view.byteLength);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([size, text, pad, raw(secs), raw(longs), raw(vels), raw(midis), raw(kinds), raw(overview), raw(ground), raw(record)]));

const kicks = parts.find((part) => part.name === "kick")!.events.filter((event) => event.sec < 60);
const punch = smooth(sound, HIGH, 40, true);
const lags: Array<[number, number]> = [];
for (let lag = -240; lag <= 240; lag += 2) {
  let sum = 0;
  for (const kick of kicks) {
    const at = Math.round(kick.sec * HIGH) + lag;
    for (let index = 0; index < 48; index++) sum += Math.abs(punch[at + index] ?? 0) - Math.abs(punch[at - index - 1] ?? 0);
  }
  lags.push([lag, sum]);
}
const best = lags.toSorted((a, b) => b[1] - a[1])[0]!;
console.log("events", events.length, "wave", ground.length, "peak", peak.toFixed(3), "record", record.length, "kick lag ms", ((best[0] / HIGH) * 1000).toFixed(1));
