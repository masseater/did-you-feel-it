import { readFileSync } from "node:fs";

export type Trace = { id: string; rate: number; start: number; samples: Float64Array };

type Block = { start: number; rate: number; data: Int32Array };

const signed = (value: number, bits: number): number => (value << (32 - bits)) >> (32 - bits);

const steim = (view: DataView, offset: number, end: number, count: number, level: number) => {
  const out = new Int32Array(count);
  const diffs: number[] = [];
  const frames = Math.floor((end - offset) / 64);
  const first = view.getInt32(offset + 4);
  for (let frame = 0; frame < frames && diffs.length < count; frame++) {
    const base = offset + frame * 64;
    const control = view.getUint32(base);
    for (let word = 1; word < 16; word++) {
      if (frame === 0 && word < 3) continue;
      const code = (control >>> (30 - 2 * word)) & 3;
      if (code === 0) continue;
      const value = view.getInt32(base + word * 4);
      const top = value >>> 30;
      let shape: [number, number];
      if (code === 1) shape = [4, 8];
      else if (level === 1) shape = code === 2 ? [2, 16] : [1, 32];
      else if (code === 2) shape = top === 1 ? [1, 30] : top === 2 ? [2, 15] : [3, 10];
      else shape = top === 0 ? [5, 6] : top === 1 ? [6, 5] : [7, 4];
      const [parts, bits] = shape;
      for (let part = parts - 1; part >= 0; part--) diffs.push(signed(value >> (part * bits), bits));
    }
  }
  out[0] = first;
  for (let i = 1; i < count; i++) out[i] = out[i - 1]! + diffs[i]!;
  return out;
};

export const readMiniseed = (path: string): Trace => {
  const file = readFileSync(path);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const blocks: Block[] = [];
  let id = "";
  let offset = 0;
  while (offset + 48 <= file.length) {
    const text = (from: number, length: number) => file.toString("latin1", offset + from, offset + from + length).trim();
    id = [text(18, 2), text(8, 5), text(13, 2), text(15, 3)].join(".");
    const year = view.getUint16(offset + 20);
    const day = view.getUint16(offset + 22);
    const start =
      Date.UTC(year, 0, 1) / 1000 +
      (day - 1) * 86400 +
      view.getUint8(offset + 24) * 3600 +
      view.getUint8(offset + 25) * 60 +
      view.getUint8(offset + 26) +
      view.getUint16(offset + 28) / 10000;
    const count = view.getUint16(offset + 30);
    const factor = view.getInt16(offset + 32);
    const multiplier = view.getInt16(offset + 34);
    const rate =
      (factor > 0 ? factor : -1 / factor) * (multiplier > 0 ? multiplier : multiplier < 0 ? -1 / multiplier : 1);
    const dataOffset = view.getUint16(offset + 44);
    let encoding = 11;
    let length = 512;
    let next = view.getUint16(offset + 46);
    while (next !== 0) {
      const type = view.getUint16(offset + next);
      if (type === 1000) {
        encoding = view.getUint8(offset + next + 4);
        length = 2 ** view.getUint8(offset + next + 6);
      }
      next = view.getUint16(offset + next + 2);
    }
    if (count > 0 && dataOffset > 0) {
      if (encoding !== 10 && encoding !== 11) throw new Error(path + ": encoding " + encoding);
      blocks.push({ start, rate, data: steim(view, offset + dataOffset, offset + length, count, encoding - 9) });
    }
    offset += length;
  }
  blocks.sort((a, b) => a.start - b.start);
  const first = blocks[0];
  const last = blocks.at(-1);
  if (first === undefined || last === undefined) throw new Error(path + ": 記録がありません");
  const { rate, start } = first;
  const total = Math.round((last.start - start) * rate) + last.data.length;
  const samples = new Float64Array(total).fill(Number.NaN);
  for (const block of blocks) {
    const at = Math.round((block.start - start) * rate);
    for (let i = 0; i < block.data.length; i++) samples[at + i] = block.data[i]!;
  }
  return { id, rate, start, samples };
};
