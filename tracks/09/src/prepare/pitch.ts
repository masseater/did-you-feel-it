import { readWav } from "../../../../common/src/wav.ts";

export const downsample = (x: Float32Array, by: number): Float32Array => {
  if (by === 1) return x;
  const taps = by * 16 + 1;
  const h = Float64Array.from({ length: taps }, (_, i) => {
    const d = i - (taps - 1) / 2;
    const s = d === 0 ? 1 / by : Math.sin((Math.PI * d) / by) / (Math.PI * d);
    return s * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)));
  });
  const out = new Float32Array(Math.floor(x.length / by));
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    const c = i * by - (taps - 1) / 2;
    for (let k = 0; k < taps; k++) v += (x[c + k] ?? 0) * h[k]!;
    out[i] = v;
  }
  return out;
};

export const yin = (x: Float32Array, sr: number, at: number, size: number, low: number, high: number): { hz: number; clarity: number } => {
  const maxLag = Math.min(Math.floor(sr / low), size - 2);
  const minLag = Math.max(2, Math.floor(sr / high));
  const d = new Float64Array(maxLag + 2);
  let run = 0;
  let best = -1;
  const c = new Float64Array(maxLag + 2);
  c[0] = 1;
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let i = 0; i < size - maxLag; i++) {
      const v = (x[at + i] ?? 0) - (x[at + i + lag] ?? 0);
      s += v * v;
    }
    d[lag] = s;
    run += s;
    c[lag] = run > 0 ? (s * lag) / run : 1;
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (c[lag]! < 0.12 && c[lag]! <= c[lag + 1]! && c[lag]! <= c[lag - 1]!) {
      best = lag;
      break;
    }
  }
  if (best < 0) {
    best = minLag;
    for (let lag = minLag; lag <= maxLag; lag++) if (c[lag]! < c[best]!) best = lag;
  }
  const a = c[best - 1] ?? c[best]!;
  const b = c[best]!;
  const e = c[best + 1] ?? b;
  const shift = (0.5 * (a - e)) / (a - 2 * b + e || 1);
  return { hz: sr / (best + (Math.abs(shift) < 1 ? shift : 0)), clarity: 1 - b };
};

export const midiOf = (hz: number): number => 69 + 12 * Math.log2(hz / 440);
const NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
export const nameOf = (m: number): string => {
  const r = Math.round(m);
  return NAMES[((r % 12) + 12) % 12]! + String(Math.floor(r / 12) - 1);
};
export const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)] ?? Number.NaN;

export const track = (
  path: string,
  low: number,
  high: number,
  options: { hopMs?: number; sizeMs?: number; from?: number; to?: number } = {},
): Array<{ sec: number; midi: number; clarity: number; db: number }> => {
  const w = readWav(path);
  const mono = Float32Array.from({ length: w.left.length }, (_, i) => 0.5 * (w.left[i]! + w.right[i]!));
  const by = Math.max(1, Math.floor(w.sampleRate / Math.max(4000, high * 10)));
  const x = downsample(mono, by);
  const sr = w.sampleRate / by;
  const hop = Math.round(((options.hopMs ?? 10) / 1000) * sr);
  const size = Math.round(((options.sizeMs ?? 2500 / low) / 1000) * sr);
  const out: Array<{ sec: number; midi: number; clarity: number; db: number }> = [];
  const from = Math.round((options.from ?? 0) * sr);
  const to = Math.min(x.length - size, Math.round((options.to ?? 1e6) * sr));
  for (let at = from; at < to; at += hop) {
    let e = 0;
    for (let i = 0; i < size; i++) e += x[at + i]! ** 2;
    const db = 10 * Math.log10(e / size + 1e-12);
    const { hz, clarity } = yin(x, sr, at, size, low, high);
    out.push({ sec: (at + size / 2) / sr, midi: midiOf(hz), clarity, db });
  }
  return out;
};
