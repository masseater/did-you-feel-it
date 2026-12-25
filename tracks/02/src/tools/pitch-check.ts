import { closeSync, openSync, readSync, fstatSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fft, SR, type Note } from "../../../../common/src/index.ts";
import { grid, pitch } from "../plan.ts";
import song from "../song.ts";

const CACHE = fileURLToPath(new URL("../../.cache/part/", import.meta.url));
const SIZE = 32768;
const bin = SR / SIZE;

const reader = (name: string): ((from: number, length: number) => Float64Array) => {
  const file = openSync(CACHE + name + ".f32", "r");
  const half = fstatSync(file).size / 2;
  process.on("exit", () => closeSync(file));
  return (from, length) => {
    const out = new Float64Array(length);
    for (const side of [0, half]) {
      const bytes = Buffer.alloc(length * 4);
      readSync(file, bytes, 0, bytes.length, side + from * 4);
      const values = new Float32Array(bytes.buffer, bytes.byteOffset, length);
      for (let index = 0; index < length; index += 1) out[index] = out[index]! + values[index]! * 0.5;
    }
    return out;
  };
};

const spectrumOf = (audio: Float64Array): Float64Array => {
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < audio.length; index += 1) real[index] = audio[index]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / audio.length));
  fft(real, imaginary);
  return Float64Array.from({ length: SIZE / 2 }, (_, index) => Math.hypot(real[index]!, imaginary[index]!));
};

const salience = (spectrum: Float64Array, hertz: number, highest: number): number => {
  let total = 0;
  for (let harmonic = 1; harmonic <= 12 && harmonic * hertz < highest; harmonic += 1) {
    const place = (harmonic * hertz) / bin;
    const whole = Math.floor(place);
    total += (spectrum[whole]! + (spectrum[whole + 1]! - spectrum[whole]!) * (place - whole)) / harmonic ** 0.6;
  }
  return total;
};

type Row = { sec: number; bar: number; midi: number; cents: number; best: number };

export const checked = (name: string, wait = 0.045): Row[] => {
  const part = song.parts[name];
  if (part === undefined) throw new Error("パートがありません: " + name);
  const read = reader(name);
  const notes = (part.events ?? []).filter((event): event is Note => "midi" in event);
  const alone = notes.filter((note) => notes.every((other) => other === note || other.step + other.len <= note.step + 0.01 || other.step >= note.step + note.len - 0.01));
  const seen = new Set<string>();
  return alone.flatMap((note) => {
    const key = [note.midi, note.len.toFixed(2), note.tag, note.glide, Math.round(note.step) % 16].join("/");
    if (seen.has(key)) return [];
    seen.add(key);
    const from = grid.sec(note.step) + (note.glide === true ? 0.1 : Math.min(wait, grid.sec(note.len) * 0.6));
    const until = Math.min(grid.sec(note.step + note.len) - 0.008, from + 0.5);
    if (until - from < 0.03) return [];
    const spectrum = spectrumOf(read(Math.round(from * SR), Math.round((until - from) * SR)));
    const wanted = pitch(note.midi);
    const highest = Math.min(6000, wanted * 9);
    const at = (cents: number): number => salience(spectrum, wanted * 2 ** (cents / 1200), highest);
    let cents = 0;
    let top = 0;
    for (let move = -70; move <= 70; move += 1) {
      const value = at(move);
      if (value > top) {
        top = value;
        cents = move;
      }
    }
    let best = 0;
    let high = 0;
    for (let semitone = -11; semitone <= 11; semitone += 1) {
      const value = Math.max(at(semitone * 100 + cents), at(semitone * 100));
      if (value > high) {
        high = value;
        best = semitone;
      }
    }
    return [{ sec: grid.sec(note.step), bar: note.step / 16, midi: note.midi, cents, best }];
  });
};

if (import.meta.main) {
  for (const item of process.argv.slice(2)) {
    const [name = "", wait] = item.split(":");
    const rows = checked(name, wait === undefined ? undefined : Number(wait));
    const sizes = rows.map(({ cents }) => Math.abs(cents)).toSorted((a, b) => a - b);
    const wrong = rows.filter(({ best }) => best !== 0);
    const off = rows.filter(({ best, cents }) => best === 0 && Math.abs(cents) > 30);
    console.log(
      [
        name.padEnd(9),
        String(rows.length).padStart(4) + " 種類の音",
        "ずれの中央値 " + String(sizes[Math.floor(sizes.length / 2)] ?? 0) + " セント",
        "読めた " + ((100 * (rows.length - wrong.length)) / Math.max(1, rows.length)).toFixed(1) + "%",
        "30 セント超 " + String(off.length),
      ].join("  "),
    );
    for (const row of [...wrong, ...off].slice(0, 8)) {
      console.log("    " + row.bar.toFixed(2) + " 小節 midi " + String(row.midi) + " ずれ " + String(row.cents) + " セント、最も強い高さ " + String(row.best) + " 半音");
    }
  }
}
