import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  db,
  eq,
  fade,
  fft,
  hann,
  highpass,
  lowpass,
  mixInto,
  normalize,
  scale,
  SR,
  stereo,
  varispeed,
  writeWav,
  type Stereo,
} from "../../../common/src/index.ts";
import { GRID, SPEED } from "./plan.ts";
import { ASSETS } from "./sources.ts";

const DAY = 86400;

const STATIONS = [
  { net: "IU", sta: "SNZO", longitude: 174.7 },
  { net: "IU", sta: "CTAO", longitude: 146.2 },
  { net: "G", sta: "CAN", longitude: 149 },
  { net: "II", sta: "AAK", longitude: 74.5 },
  { net: "II", sta: "SUR", longitude: 20.8 },
  { net: "II", sta: "BFO", longitude: 8.3 },
  { net: "IU", sta: "PAB", longitude: -4.3 },
  { net: "II", sta: "ALE", longitude: -62.4 },
  { net: "IU", sta: "LVC", longitude: -68.9 },
  { net: "IU", sta: "TUC", longitude: -110.8 },
  { net: "IU", sta: "COLA", longitude: -147.9 },
  { net: "II", sta: "KDAK", longitude: -152.6 },
] as const;

const LAP_SEC = 11038;
const LAP_SPEED = LAP_SEC / GRID.stepSec;

const QUIET = { from: "2018-05-18T06:00:00Z", days: 34.5 } as const;
const STRIKE = { from: "2013-05-24T05:44:49Z", days: 6, stations: ["II.BFO", "IU.CTAO", "II.SUR", "G.CAN", "II.ESK"] } as const;

const records = async (net: string, sta: string, from: number, sec: number): Promise<Float32Array> => {
  const folder = join(ASSETS, "..", ".cache", "seismic");
  mkdirSync(folder, { recursive: true });
  const stamp = (time: number): string => new Date(time * 1000).toISOString().slice(0, 19);
  const file = join(folder, [net, sta, stamp(from).replaceAll(":", ""), String(sec)].join(".") + ".mseed");
  if (!existsSync(file)) {
    const query = new URLSearchParams({ net, sta, loc: "00", cha: "LHZ", starttime: stamp(from), endtime: stamp(from + sec) });
    const response = await fetch("https://service.earthscope.org/fdsnws/dataselect/1/query?" + String(query));
    if (!response.ok) throw new Error(net + "." + sta + " " + String(response.status));
    writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
  }
  const globals = globalThis as Record<string, unknown>;
  globals["HTMLElement"] ??= class {};
  globals["customElements"] ??= { define: () => undefined, get: () => undefined };
  const { miniseed } = await import("seisplotjs");
  const bytes = readFileSync(file);
  const out = new Float32Array(sec).fill(Number.NaN);
  for (const record of miniseed.parseDataRecords(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))) {
    const start = Math.round(record.header.startTime.toMillis() / 1000 - from);
    record.decompress().forEach((value: number, index: number) => {
      if (start + index >= 0 && start + index < sec) out[start + index] = value;
    });
  }
  let held = 0;
  for (let index = 0; index < sec; index += 1) {
    if (Number.isNaN(out[index]!)) out[index] = held;
    else held = out[index]!;
  }
  const mean = out.reduce((total, value) => total + value / sec, 0);
  return out.map((value) => value - mean);
};

const whiten = (audio: Float32Array, windowSec: number, limit: number): Float32Array => {
  const cell = Math.round((windowSec * SR) / 4);
  const count = Math.ceil(audio.length / cell);
  const level = Float64Array.from({ length: count }, (_, index) => {
    let power = 0;
    for (let at = index * cell; at < Math.min(audio.length, (index + 1) * cell); at += 1) power += audio[at]! ** 2 / cell;
    return Math.sqrt(power);
  });
  const middle = [...level].sort((first, second) => first - second)[Math.floor(count / 2)]!;
  const gain = level.map((value) => 1 / Math.max(value, middle / limit));
  const out = new Float32Array(audio.length);
  for (let index = 0; index < out.length; index += 1) {
    const place = index / cell - 0.5;
    const lower = Math.max(0, Math.min(count - 1, Math.floor(place)));
    const upper = Math.min(count - 1, lower + 1);
    out[index] = audio[index]! * (gain[lower]! + (gain[upper]! - gain[lower]!) * Math.max(0, Math.min(1, place - lower)));
  }
  return out;
};

const calmSpectrum = (audio: Float32Array, size: number): Float64Array => {
  const window = hann(size);
  const frames: Float64Array[] = [];
  for (let start = 0; start + size <= audio.length; start += size / 4) {
    const real = Float64Array.from({ length: size }, (_, index) => audio[start + index]! * window[index]!);
    const imaginary = new Float64Array(size);
    fft(real, imaginary);
    frames.push(Float64Array.from({ length: size / 2 }, (_, bin) => real[bin]! ** 2 + imaginary[bin]! ** 2));
  }
  return Float64Array.from({ length: size / 2 }, (_, bin) => {
    const column = frames.map((frame) => frame[bin]!).sort((first, second) => first - second);
    const calm = column.slice(0, Math.ceil(column.length * 0.4));
    return calm.reduce((total, value) => total + value, 0) / calm.length;
  });
};

const excessOf = (spectrum: Float64Array, size: number): Float64Array => {
  const reach = Math.round((12 * size) / SR);
  return Float64Array.from({ length: size / 2 }, (_, bin) => {
    let base = 0;
    let count = 0;
    for (let near = Math.max(1, bin - reach); near <= Math.min(size / 2 - 1, bin + reach); near += 1) {
      base += Math.log(spectrum[near]! + 1e-30);
      count += 1;
    }
    return Math.log(spectrum[bin]! + 1e-30) - base / count;
  });
};

const comb = (excess: Float64Array, power: number): Float64Array =>
  excess.map((_, bin) => {
    const near = [-1, 0, 1].reduce((total, offset) => total + (excess[bin + offset] ?? 0) / 3, 0);
    return Math.exp(Math.max(-0.6, Math.min(0.6, near)) * power);
  });

const filterBy = (audio: Float32Array, gain: Float64Array, size: number): Float32Array => {
  const window = hann(size);
  const out = new Float32Array(audio.length);
  for (let start = -size / 2; start < audio.length; start += size / 4) {
    const real = Float64Array.from({ length: size }, (_, index) => (audio[start + index] ?? 0) * window[index]!);
    const imaginary = new Float64Array(size);
    fft(real, imaginary);
    for (let bin = 0; bin < size / 2; bin += 1) {
      real[bin]! *= gain[bin]!;
      imaginary[bin]! *= gain[bin]!;
      real[(size - bin) % size]! *= bin === 0 ? 1 : gain[bin]!;
      imaginary[(size - bin) % size]! *= bin === 0 ? 1 : gain[bin]!;
    }
    fft(real, imaginary, true);
    for (let index = 0; index < size; index += 1) {
      if (start + index >= 0 && start + index < out.length) out[start + index]! += (real[index]! * window[index]!) / 1.5;
    }
  }
  return out;
};

const place = (longitude: number): number => Math.max(-0.95, Math.min(0.95, longitude / 185));

const buildQuiet = async (): Promise<{ hum: Stereo; sea: Stereo }> => {
  const from = Date.parse(QUIET.from) / 1000;
  const sec = Math.round(QUIET.days * DAY);
  const heard = await Promise.all(
    STATIONS.map(async (station) => ({ ...station, audio: varispeed(await records(station.net, station.sta, from, sec), LAP_SPEED / SR) })),
  );
  const size = 65536;
  const modes = heard.map(({ audio }) => whiten(lowpass(highpass(audio, 240, 48), 900, 48), 1.2, 1.3));
  const stacked = new Float64Array(size / 2);
  for (const { audio } of heard) {
    excessOf(calmSpectrum(audio, size), size).forEach((value, bin) => (stacked[bin]! += value / heard.length));
  }
  const gain = comb(stacked, 9);
  const length = modes[0]!.length;
  const hum = stereo(length);
  const sea = stereo(length);
  heard.forEach(({ audio, longitude }, index) => {
    mixInto(hum, normalize(filterBy(modes[index]!, gain, size), -12), 0, { pan: place(longitude) });
    const surf = whiten(lowpass(highpass(audio, 2600, 24), 15500, 24), 1.6, 1.6);
    mixInto(sea, normalize(surf, -12), 0, { pan: -place(longitude) * 0.9 });
  });
  return { hum: normalize(hum, -3), sea: normalize(sea, -3) };
};

const buildStrike = async (): Promise<Stereo> => {
  const from = Date.parse(STRIKE.from) / 1000;
  const lead = 7200;
  const sec = STRIKE.days * DAY + lead;
  const out = stereo(Math.floor((STRIKE.days * DAY) / (SPEED / SR)));
  const pans = [-0.7, 0.7, -0.3, 0.35, 0];
  for (const [index, name] of STRIKE.stations.entries()) {
    const [net = "", sta = ""] = name.split(".");
    const audio = highpass(varispeed(await records(net, sta, from - lead, sec), SPEED / SR), 34, 24);
    const cut = audio.slice(Math.round(lead / (SPEED / SR)));
    const lifted = cut.map((value, at) => {
      const time = at / SR;
      return value * db(Math.min(34, 13 * Math.log2(1 + time / 0.03) * 0.62));
    });
    const tone = eq(lifted, [{ kind: "highCut", hz: 5200, slope: 12 }, { kind: "highShelf", hz: 900, db: -6 }]);
    mixInto(out, normalize(tone, -6), 0, { pan: pans[index] ?? 0 });
  }
  return normalize(fade(out, 0.0005, 1.2), -1);
};

if (import.meta.main) {
  mkdirSync(join(ASSETS, "earth"), { recursive: true });
  const { hum, sea } = await buildQuiet();
  writeWav(join(ASSETS, "earth", "hum.wav"), hum, 24);
  writeWav(join(ASSETS, "earth", "sea.wav"), sea, 24);
  writeWav(join(ASSETS, "earth", "strike.wav"), scale(await buildStrike(), 1), 24);
  console.log("静かな日の記録 " + (hum.left.length / SR).toFixed(2) + " 秒");
}
