import { readFileSync } from "node:fs";

export type Trace = { startSec: number; rate: number; data: Float64Array };

const signExtend = (value: number, bits: number) => (value << (32 - bits)) >> (32 - bits);

const readStart = (view: DataView, at: number) => {
  const year = view.getUint16(at);
  const day = view.getUint16(at + 2);
  const base = Date.UTC(year, 0, 1) / 1000 + (day - 1) * 86400;
  return (
    base +
    view.getUint8(at + 4) * 3600 +
    view.getUint8(at + 5) * 60 +
    view.getUint8(at + 6) +
    view.getUint16(at + 8) / 10000
  );
};

const STEIM2: Record<string, readonly [number, number]> = {
  "2:1": [1, 30],
  "2:2": [2, 15],
  "2:3": [3, 10],
  "3:0": [5, 6],
  "3:1": [6, 5],
  "3:2": [7, 4],
};

const decodeSteim = (view: DataView, from: number, to: number, count: number, version: 1 | 2) => {
  const diffs: number[] = [];
  let first = 0;
  let last = 0;
  for (let frame = from; frame + 64 <= to && diffs.length < count + 1; frame += 64) {
    const control = view.getUint32(frame);
    for (let w = 1; w < 16; w++) {
      const at = frame + w * 4;
      if (frame === from && w === 1) {
        first = view.getInt32(at);
        continue;
      }
      if (frame === from && w === 2) {
        last = view.getInt32(at);
        continue;
      }
      const code = (control >>> (30 - 2 * w)) & 3;
      if (code === 0) continue;
      const word = view.getUint32(at);
      if (code === 1) {
        for (let b = 0; b < 4; b++) diffs.push(view.getInt8(at + b));
        continue;
      }
      if (version === 1) {
        if (code === 2) diffs.push(view.getInt16(at), view.getInt16(at + 2));
        else diffs.push(view.getInt32(at));
        continue;
      }
      const found = STEIM2[`${code}:${word >>> 30}`];
      if (!found) throw new Error(`steim2 ${code}:${word >>> 30}`);
      const [n, bits] = found;
      for (let k = n - 1; k >= 0; k--) {
        diffs.push(signExtend((word >>> (k * bits)) & (2 ** bits - 1), bits));
      }
    }
  }
  const out = new Float64Array(count);
  let x = first;
  out[0] = x;
  for (let i = 1; i < count; i++) {
    x += diffs[i]!;
    out[i] = x;
  }
  if (Math.abs(x - last) > 0.5) throw new Error(`steim check ${x} ${last}`);
  return out;
};

type Record_ = { start: number; rate: number; data: Float64Array };

const readRecords = (path: string): Record_[] => {
  const buf = readFileSync(path);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const records: Record_[] = [];
  let at = 0;
  while (at + 48 <= buf.length) {
    const start = readStart(view, at + 20);
    const count = view.getUint16(at + 30);
    const factor = view.getInt16(at + 32);
    const mult = view.getInt16(at + 34);
    const dataOffset = view.getUint16(at + 44);
    let blockette = view.getUint16(at + 46);
    let length = 4096;
    let encoding = 11;
    let rate =
      factor > 0
        ? mult > 0
          ? factor * mult
          : -factor / mult
        : mult > 0
          ? -mult / factor
          : 1 / (factor * mult);
    while (blockette) {
      const type = view.getUint16(at + blockette);
      const next = view.getUint16(at + blockette + 2);
      if (type === 1000) {
        encoding = view.getUint8(at + blockette + 4);
        length = 2 ** view.getUint8(at + blockette + 6);
      }
      if (type === 100) rate = view.getFloat32(at + blockette + 4);
      blockette = next;
    }
    if (count > 0) {
      const from = at + dataOffset;
      const data =
        encoding === 10 || encoding === 11
          ? decodeSteim(view, from, at + length, count, encoding === 10 ? 1 : 2)
          : Float64Array.from({ length: count }, (_, i) =>
              encoding === 3 ? view.getInt32(from + i * 4) : view.getFloat32(from + i * 4),
            );
      records.push({ start, rate, data });
    }
    at += length;
  }
  return records.sort((a, b) => a.start - b.start);
};

export const readMseed = (path: string): Trace[] => {
  const traces: Trace[] = [];
  let group: Record_[] = [];
  const flush = () => {
    const head = group[0];
    if (!head) return;
    const data = new Float64Array(group.reduce((n, r) => n + r.data.length, 0));
    let n = 0;
    for (const r of group) {
      data.set(r.data, n);
      n += r.data.length;
    }
    traces.push({ startSec: head.start, rate: head.rate, data });
    group = [];
  };
  let expected = Number.NaN;
  for (const r of readRecords(path)) {
    if (group.length && Math.abs(r.start - expected) > 1.5 / r.rate) flush();
    group.push(r);
    expected = r.start + r.data.length / r.rate;
  }
  flush();
  return traces;
};
