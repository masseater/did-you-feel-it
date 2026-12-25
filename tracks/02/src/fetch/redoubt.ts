import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fft, hann } from "../../../../common/src/index.ts";

const ASSETS = fileURLToPath(new URL("../../assets/", import.meta.url));
const RATE = 100;
const SERVICE = "https://service.earthscope.org/fdsnws/dataselect/1/query";

Object.assign(globalThis, {
  HTMLElement: class {},
  customElements: { define: () => undefined, get: () => undefined },
});
const { miniseed } = await import("seisplotjs");

const record = async (station: string, start: string, lengthSec: number): Promise<Float32Array> => {
  const from = Date.parse(start + "Z");
  const end = new Date(from + lengthSec * 1000).toISOString().slice(0, 19);
  const query = new URLSearchParams({ net: "AV", sta: station, loc: "--", cha: "EHZ", starttime: start, endtime: end });
  const response = await fetch(SERVICE + "?" + query.toString());
  if (response.status !== 200) throw new Error("地震計の記録を取れません: " + String(response.status) + " " + query.toString());
  const out = new Float32Array(lengthSec * RATE);
  let total = 0;
  let filled = 0;
  for (const part of miniseed.parseDataRecords(await response.arrayBuffer())) {
    const samples = part.decompress();
    const at = Math.round(((part.header.startTime.toMillis() - from) / 1000) * RATE);
    samples.forEach((value: number, index: number) => {
      if (at + index < 0 || at + index >= out.length) return;
      out[at + index] = value;
      total += value;
      filled += 1;
    });
  }
  if (filled < out.length * 0.999) throw new Error("記録に欠けがあります: " + station + " " + start);
  return out.map((value) => value - total / filled);
};

const highpass = (input: Float32Array, cutoff: number): Float32Array => {
  const amount = 1 - Math.exp((-2 * Math.PI * cutoff) / RATE);
  let low = 0;
  return input.map((value) => {
    low += amount * (value - low);
    return value - low;
  });
};

const BEFORE = 100;
const SIZE = 700;
const COMPARED = [60, 420] as const;

const norm = (values: Float32Array): number => {
  let total = 0;
  for (let index = COMPARED[0]; index < COMPARED[1]; index += 1) total += values[index]! ** 2;
  return Math.sqrt(total);
};

const stackQuakes = (input: Float32Array): { wave: Float32Array; times: number[] } => {
  const audio = highpass(input, 1);
  const cumulative = new Float64Array(audio.length + 1);
  audio.forEach((value, index) => {
    cumulative[index + 1] = cumulative[index]! + value * value;
  });
  const mean = (from: number, to: number): number => (cumulative[to]! - cumulative[from]!) / (to - from);
  const ratioAt = (index: number): number => mean(index, index + 20) / (mean(index - 300, index - 20) + 1e-9);
  const found: Array<{ at: number; ratio: number }> = [];
  for (let index = 800; index < audio.length - SIZE; index += 1) {
    if (ratioAt(index) <= 12) continue;
    let best = index;
    for (let near = index; near < index + 60; near += 1) if (ratioAt(near) > ratioAt(best)) best = near;
    found.push({ at: best, ratio: ratioAt(best) });
    index = best + 200;
  }
  found.sort((first, second) => second.ratio - first.ratio);
  const cut = (at: number): Float32Array => audio.slice(at - BEFORE, at - BEFORE + SIZE);
  const match = (shape: Float32Array, at: number, span: number): { lag: number; value: number } => {
    const power = norm(shape);
    let best = { lag: 0, value: -1 };
    for (let lag = -span; lag <= span; lag += 1) {
      const window = cut(at + lag);
      let dot = 0;
      for (let index = COMPARED[0]; index < COMPARED[1]; index += 1) dot += shape[index]! * window[index]!;
      const value = dot / (power * norm(window) + 1e-9);
      if (value > best.value) best = { lag, value };
    }
    return best;
  };
  const families = found.slice(0, 25).map(({ at }) => {
    const shape = cut(at);
    return { shape, count: found.filter((quake) => match(shape, quake.at, 40).value > 0.6).length };
  });
  let { shape } = families.toSorted((first, second) => second.count - first.count)[0]!;
  let times: number[] = [];
  for (let round = 0; round < 4; round += 1) {
    const total = new Float32Array(SIZE);
    times = [];
    for (const { at } of found) {
      const { lag, value } = match(shape, at, 60);
      if (value < 0.6) continue;
      const window = cut(at + lag);
      const level = (value * value) / norm(window);
      window.forEach((sample, index) => {
        total[index]! += sample * level;
      });
      times.push((at + lag) / RATE);
    }
    shape = total;
  }
  const peak = shape.reduce((high, value) => Math.max(high, Math.abs(value)), 0);
  return { wave: shape.map((value) => value / peak), times: times.sort((first, second) => first - second) };
};

const LOW_HZ = 2.4;
const HIGH_HZ = 26;
const STEPS = 280;
const FFT_SIZE = 8192;

const followTone = (audio: Float32Array, fromSec: number, toSec: number): Array<[sec: number, hz: number]> => {
  const frequencies = Array.from({ length: STEPS }, (_, step) => LOW_HZ * (HIGH_HZ / LOW_HZ) ** (step / (STEPS - 1)));
  const times = Array.from({ length: Math.floor((toSec - fromSec) * 2) + 1 }, (_, index) => fromSec + index / 2);
  const evidence = times.map((sec) => {
    const span = sec < 760 ? 10 : sec < 812 ? 5 : 2.6;
    const count = Math.round(span * RATE);
    const window = hann(count);
    const real = new Float64Array(FFT_SIZE);
    const imaginary = new Float64Array(FFT_SIZE);
    const start = Math.round((sec - span / 2) * RATE);
    for (let index = 0; index < count; index += 1) real[index] = (audio[start + index] ?? 0) * window[index]!;
    fft(real, imaginary);
    const level = (hz: number): number => {
      const bin = Math.round((hz * FFT_SIZE) / RATE);
      return bin < FFT_SIZE / 2 ? 10 * Math.log10(real[bin]! ** 2 + imaginary[bin]! ** 2 + 1e-12) : -120;
    };
    const lifted = (hz: number): number => {
      const around = Array.from({ length: 41 }, (_, index) => level(hz * 2 ** ((index - 20) / 32))).sort((a, b) => a - b);
      return level(hz) - around[20]!;
    };
    return frequencies.map((hz) => Math.max(-6, lifted(hz)) + 0.4 * Math.max(-6, hz * 2 < 48 ? lifted(hz * 2) : 0));
  });
  const cost = evidence.map((row) => Float64Array.from(row));
  const back = evidence.map(() => new Int32Array(STEPS));
  for (let time = 1; time < times.length; time += 1) {
    const loose = times[time]! > 800 ? 0.02 : times[time]! > 740 ? 0.12 : 0.6;
    for (let step = 0; step < STEPS; step += 1) {
      let best = Number.NEGATIVE_INFINITY;
      for (let before = Math.max(0, step - 14); before <= Math.min(STEPS - 1, step + 14); before += 1) {
        const value = cost[time - 1]![before]! - loose * (step - before) ** 2;
        if (value > best) {
          best = value;
          back[time]![step] = before;
        }
      }
      cost[time]![step] = best + evidence[time]![step]!;
    }
  }
  let at = cost.at(-1)!.reduce((best, value, step, row) => (value > row[best]! ? step : best), 0);
  const path = times.map(() => 0);
  for (let time = times.length - 1; time >= 0; time -= 1) {
    path[time] = Math.log2(frequencies[at]!);
    at = back[time]![at]!;
  }
  return times.map((sec, index) => {
    const reach = sec < 800 ? 8 : 2;
    let total = 0;
    let weight = 0;
    for (let near = Math.max(0, index - reach); near <= Math.min(path.length - 1, index + reach); near += 1) {
      const share = 1 + reach - Math.abs(near - index);
      total += path[near]! * share;
      weight += share;
    }
    return [sec, Number((2 ** (total / weight)).toFixed(3))];
  });
};

const float32Wav = (audio: Float32Array): Buffer => {
  const file = Buffer.alloc(44 + audio.length * 4);
  file.write("RIFF", 0, "latin1");
  file.writeUInt32LE(file.length - 8, 4);
  file.write("WAVEfmt ", 8, "latin1");
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(3, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 4, 28);
  file.writeUInt16LE(4, 32);
  file.writeUInt16LE(32, 34);
  file.write("data", 36, "latin1");
  file.writeUInt32LE(audio.length * 4, 40);
  audio.forEach((value, index) => file.writeFloatLE(value, 44 + index * 4));
  return file;
};

const SWARM_START = "2009-03-27T06:40:00";
const SCREAM_START = "2009-03-28T03:10:00";

mkdirSync(ASSETS, { recursive: true });
const swarm = await record("REF", SWARM_START, 66 * 60);
const { wave, times } = stackQuakes(swarm);
writeFileSync(ASSETS + "quake.wav", float32Wav(wave));
const scream = await record("REF", SCREAM_START, 20 * 60);
const tone = followTone(scream, 380, 834);
writeFileSync(ASSETS + "scream.wav", float32Wav(scream.map((value) => value / 9000)));
const farther = await record("RDN", SCREAM_START, 20 * 60);
writeFileSync(ASSETS + "scream-rdn.wav", float32Wav(farther.map((value) => value / 9000)));
writeFileSync(
  ASSETS + "redoubt.json",
  JSON.stringify({
    source: "AV.REF..EHZ、アラスカ火山観測所。https://doi.org/10.7914/SN/AV",
    sampleRate: RATE,
    quake: { file: "quake.wav", start: SWARM_START, stacked: times.length, onsetSample: BEFORE, times },
    scream: { file: "scream.wav", second: "scream-rdn.wav", start: SCREAM_START, countsPerUnit: 9000, tone },
  }),
);
console.log("重ねた地震 " + String(times.length) + " 個、唸りの記録 " + String(scream.length / RATE) + " 秒");
