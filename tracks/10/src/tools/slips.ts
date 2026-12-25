import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fft } from "../../../../common/src/fft.ts";
import { readMseed } from "./mseed.ts";

type Anchor = readonly [minute: number, hz: number];
type Source = { name: string; path: string; onset: string; endMinute: number; anchors: readonly Anchor[] };

const root = fileURLToPath(new URL("../../", import.meta.url));
const sources: Source[] = [
  {
    name: "slip1",
    path: root + ".sources/slip1.mseed",
    onset: "2010-12-18T13:09:18Z",
    endMinute: 23.5,
    anchors: [[0, 49], [0.6, 42], [1.2, 38.6], [2, 38.8], [3, 33.5], [4.5, 28.5], [6, 25.3], [8, 22.3], [11, 22], [12.5, 19.6], [14.5, 15], [17, 12], [19, 10.7], [21, 10.1], [23.5, 9.9]],
  },
  {
    name: "slip2",
    path: root + ".sources/slip2.mseed",
    onset: "2010-12-18T22:49:12Z",
    endMinute: 25,
    anchors: [[0, 48], [0.4, 39], [1.4, 35], [2.4, 28.5], [4, 25], [6, 21.7], [8, 17.6], [10.2, 15.6], [12, 17.2], [13.5, 16.8], [15.6, 14.8], [18, 16.2], [19.8, 16], [22, 14.6], [25, 13.6]],
  },
];

const SIZE = 2048;
const HOP_SEC = 2;

const at = (points: readonly Anchor[], minute: number): number => {
  const next = points.findIndex(([m]) => m >= minute);
  if (next <= 0) return points[next === 0 ? 0 : points.length - 1]![1];
  const [m0, f0] = points[next - 1]!;
  const [m1, f1] = points[next]!;
  return f0 * (f1 / f0) ** ((minute - m0) / (m1 - m0));
};

const result: Record<string, unknown> = {};
for (const source of sources) {
  const traces = readMseed(source.path);
  const rate = traces[0]!.rate;
  const onset = Date.parse(source.onset) / 1000;
  const lead = 60;
  const total = Math.round((source.endMinute * 60 + lead * 3) * rate);
  const x = new Float64Array(total);
  for (const t of traces) {
    const offset = Math.round((t.startSec - (onset - lead)) * rate);
    for (let i = 0; i < t.data.length; i += 1) if (offset + i >= 0 && offset + i < total) x[offset + i] = t.data[i]!;
  }
  const frames = Math.floor((total / rate - 12) / HOP_SEC);
  const bins = SIZE / 2;
  const level = Array.from({ length: frames }, () => new Float64Array(bins));
  for (let frame = 0; frame < frames; frame += 1) {
    const center = Math.round((frame * HOP_SEC + 6) * rate);
    const re = new Float64Array(SIZE);
    const im = new Float64Array(SIZE);
    let mean = 0;
    for (let i = 0; i < SIZE; i += 1) mean += x[center - SIZE / 2 + i] ?? 0;
    mean /= SIZE;
    for (let i = 0; i < SIZE; i += 1) re[i] = ((x[center - SIZE / 2 + i] ?? 0) - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
    fft(re, im);
    for (let k = 0; k < bins; k += 1) level[frame]![k] = 10 * Math.log10(re[k]! ** 2 + im[k]! ** 2 + 1e-3);
  }
  const white = level.map((row) => {
    const outRow = new Float64Array(bins);
    const reach = 24;
    for (let k = 0; k < bins; k += 1) {
      const near = Array.from(row.subarray(Math.max(0, k - reach), Math.min(bins, k + reach + 1))).sort((a, b) => a - b);
      outRow[k] = row[k]! - near[Math.floor(near.length / 2)]!;
    }
    return outRow;
  });
  const smooth = white.map((_, frame) => {
    const row = new Float64Array(bins);
    for (let k = 0; k < bins; k += 1) row[k] = ((white[frame - 1]?.[k] ?? 0) + 2 * white[frame]![k]! + (white[frame + 1]?.[k] ?? 0)) / 4;
    return row;
  });
  const hzOf = (k: number): number => (k * rate) / SIZE;
  const minuteOf = (frame: number): number => (frame * HOP_SEC + 6 - lead) / 60;
  const from = Math.ceil((lead - 6) / HOP_SEC);
  const to = Math.min(frames - 1, Math.floor((source.endMinute * 60 + lead - 6) / HOP_SEC));

  const reach = 40;
  let previousCost = new Float64Array(reach * 2 + 1);
  const back: Int16Array[] = [];
  const centers: number[] = [];
  for (let frame = from; frame <= to; frame += 1) {
    const center = Math.round((at(source.anchors, minuteOf(frame)) * SIZE) / rate);
    centers.push(center);
    const cost = new Float64Array(reach * 2 + 1).fill(-1e9);
    const choice = new Int16Array(reach * 2 + 1);
    for (let i = 0; i <= reach * 2; i += 1) {
      const k = center - reach + i;
      if (k < 60) continue;
      const own = smooth[frame]![k]! - 0.012 * (i - reach) ** 2;
      let best = frame === from ? 0 : -1e9;
      if (frame > from) {
        const before = centers[centers.length - 2]!;
        for (let j = Math.max(0, i + center - before - 6); j <= Math.min(reach * 2, i + center - before + 6); j += 1) {
          const move = k - (before - reach + j);
          const value = previousCost[j]! - 0.5 * Math.abs(move);
          if (value > best) { best = value; choice[i] = j; }
        }
      }
      cost[i] = best + own;
    }
    back.push(choice);
    previousCost = cost;
  }
  let index = previousCost.reduce((best, value, i) => (value > previousCost[best]! ? i : best), 0);
  const ridge: Array<[number, number, number]> = [];
  for (let step = back.length - 1; step >= 0; step -= 1) {
    const frame = from + step;
    const k = centers[step]! - reach + index;
    const a = smooth[frame]![k - 1]!;
    const b = smooth[frame]![k]!;
    const c = smooth[frame]![k + 1]!;
    const shift = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / (a - 2 * b + c || 1)));
    ridge.push([minuteOf(frame), hzOf(k + shift), level[frame]![k]!]);
    index = back[step]![index]!;
  }
  ridge.reverse();

  type Track = { points: Array<[number, number, number]>; lastFrame: number; lastK: number; slope: number };
  const open: Track[] = [];
  const done: Track[] = [];
  for (let frame = from; frame <= to; frame += 1) {
    const row = smooth[frame]!;
    const peaks: Array<{ k: number; value: number }> = [];
    for (let k = 90; k < 930; k += 1) if (row[k]! > 6 && row[k]! >= row[k - 1]! && row[k]! > row[k + 1]!) peaks.push({ k, value: row[k]! });
    peaks.sort((a, b) => b.value - a.value);
    const used = new Set<Track>();
    for (const peak of peaks) {
      let best: Track | undefined;
      let distance = Infinity;
      for (const track of open) {
        if (used.has(track)) continue;
        const gap = frame - track.lastFrame;
        const expected = track.lastK + track.slope * gap;
        const d = Math.abs(peak.k - expected);
        const allowed = 2.5 + 0.012 * peak.k + gap * 0.8;
        if (d < allowed && d < distance) { distance = d; best = track; }
      }
      const a = row[peak.k - 1]!;
      const c = row[peak.k + 1]!;
      const shift = (0.5 * (a - c)) / (a - 2 * peak.value + c || 1);
      const point: [number, number, number] = [minuteOf(frame), hzOf(peak.k + shift), peak.value];
      if (best === undefined) {
        const track: Track = { points: [point], lastFrame: frame, lastK: peak.k, slope: 0 };
        open.push(track);
        used.add(track);
      } else {
        const gap = frame - best.lastFrame;
        best.slope = 0.8 * best.slope + 0.2 * ((peak.k - best.lastK) / gap);
        best.points.push(point);
        best.lastFrame = frame;
        best.lastK = peak.k;
        used.add(best);
      }
    }
    for (let i = open.length - 1; i >= 0; i -= 1) if (frame - open[i]!.lastFrame > 5) done.push(...open.splice(i, 1));
  }
  done.push(...open);
  const kept = done
    .filter((track) => track.points.length >= 35)
    .map((track) => ({ track, score: track.points.reduce((s, p) => s + p[2], 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 32)
    .map(({ track }) => track.points);
  const thin = (points: Array<[number, number, number]>, every: number): Array<[number, number, number]> =>
    points.filter((_, i) => i % every === 0 || i === points.length - 1).map(([m, f, l]) => [Number(m.toFixed(3)), Number(f.toFixed(3)), Number(l.toFixed(1))]);
  result[source.name] = { station: "2C.BB09.HHE", onset: source.onset, minutes: source.endMinute, ridge: thin(ridge, 2), tracks: kept.map((points) => thin(points, 3)) };
  const show = thin(ridge, 30);
  console.log(source.name, "ridge", show.map(([m, f]) => m.toFixed(1) + ":" + f.toFixed(1)).join(" "));
  console.log("  tracks", kept.length, kept.slice(0, 14).map((p) => p[0]![0].toFixed(1) + "-" + p.at(-1)![0].toFixed(1) + " " + p[0]![1].toFixed(0) + ">" + p.at(-1)![1].toFixed(0)).join(" | "));
}
writeFileSync(root + "src/data/slips.json", JSON.stringify(result));
