export type Trace = { station: string; channel: string; startSec: number; rate: number; samples: Float32Array };

type Piece = { key: string; startSec: number; rate: number; samples: number[] };

const signed = (value: number, bits: number): number => (value << (32 - bits)) >> (32 - bits);

const differences = (word: number, kind: number, steim: number): number[] => {
  if (kind === 0) return [];
  if (kind === 1) return [24, 16, 8, 0].map((shift) => signed(word >>> shift, 8));
  if (steim === 1) return kind === 2 ? [word >> 16, signed(word, 16)] : [word | 0];
  const inner = word >>> 30;
  const layout: Record<string, readonly [number, number]> = {
    "2/1": [1, 30],
    "2/2": [2, 15],
    "2/3": [3, 10],
    "3/0": [5, 6],
    "3/1": [6, 5],
    "3/2": [7, 4],
  };
  const [count, bits] = layout[String(kind) + "/" + String(inner)] ?? [0, 0];
  return Array.from({ length: count }, (_, index) => signed(word >>> (bits * (count - 1 - index)), bits));
};

const steimOf = (view: DataView, from: number, to: number, count: number, version: number): number[] => {
  const out: number[] = [];
  let first = 0;
  let value = 0;
  for (let frame = from; frame + 64 <= to && out.length < count; frame += 64) {
    const control = view.getUint32(frame);
    for (let index = 1; index < 16 && out.length < count; index += 1) {
      const word = view.getInt32(frame + index * 4);
      if (frame === from && index === 1) {
        first = word;
        continue;
      }
      if (frame === from && index === 2) continue;
      for (const change of differences(word, (control >>> (30 - index * 2)) & 3, version)) {
        if (out.length >= count) break;
        value = out.length === 0 ? first : value + change;
        out.push(value);
      }
    }
  }
  return out;
};

const pieceAt = (view: DataView, bytes: Uint8Array, at: number): { piece: Piece; size: number } => {
  const text = (from: number, to: number): string =>
    String.fromCharCode(...bytes.subarray(at + from, at + to)).trim();
  const year = view.getUint16(at + 20);
  const day = view.getUint16(at + 22);
  const startSec =
    Date.UTC(year, 0, day, bytes[at + 24], bytes[at + 25], bytes[at + 26]) / 1000 + view.getUint16(at + 28) / 10000;
  const factor = view.getInt16(at + 32);
  const multiplier = view.getInt16(at + 34);
  const rate = (factor > 0 ? factor : -1 / factor) * (multiplier > 0 ? multiplier : -1 / multiplier);
  let blockette = view.getUint16(at + 46);
  let encoding = 11;
  let size = 512;
  while (blockette !== 0) {
    if (view.getUint16(at + blockette) === 1000) {
      encoding = bytes[at + blockette + 4]!;
      size = 2 ** bytes[at + blockette + 6]!;
    }
    blockette = view.getUint16(at + blockette + 2);
  }
  if (encoding !== 10 && encoding !== 11) throw new Error("読めない符号化です: " + String(encoding));
  const samples = steimOf(view, at + view.getUint16(at + 44), at + size, view.getUint16(at + 30), encoding - 9);
  return { piece: { key: text(8, 13) + "/" + text(15, 18), startSec, rate, samples }, size };
};

export const readSeed = (bytes: Uint8Array): Trace[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pieces: Piece[] = [];
  for (let at = 0; at + 48 <= bytes.length; ) {
    const { piece, size } = pieceAt(view, bytes, at);
    pieces.push(piece);
    at += size;
  }
  return Object.entries(Object.groupBy(pieces, (piece) => piece.key)).map(([key, group]) => {
    const ordered = (group ?? []).toSorted((one, two) => one.startSec - two.startSec);
    const [station = "", channel = ""] = key.split("/");
    const startSec = ordered[0]?.startSec ?? 0;
    const rate = ordered[0]?.rate ?? 40;
    const last = ordered.at(-1);
    const length = last === undefined ? 0 : Math.round((last.startSec - startSec) * rate) + last.samples.length;
    const samples = new Float32Array(length);
    for (const piece of ordered) samples.set(piece.samples, Math.round((piece.startSec - startSec) * rate));
    return { station, channel, startSec, rate, samples };
  });
};
