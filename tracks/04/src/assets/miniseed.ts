export type Trace = { startMs: number; sampleRate: number; samples: Float64Array };

const signed = (value: number, bits: number): number => (value << (32 - bits)) >> (32 - bits);

const differencesOf = (word: number, code: number, steim: 1 | 2): number[] => {
  if (code === 1) return [signed(word >>> 24, 8), signed(word >>> 16, 8), signed(word >>> 8, 8), signed(word, 8)];
  if (steim === 1) return code === 2 ? [signed(word >>> 16, 16), signed(word, 16)] : [word | 0];
  const kind = word >>> 30;
  const unpack = (count: number, bits: number): number[] =>
    Array.from({ length: count }, (_, index) => signed(word >>> (bits * (count - 1 - index)), bits));
  if (code === 2) {
    if (kind === 1) return unpack(1, 30);
    if (kind === 2) return unpack(2, 15);
    return unpack(3, 10);
  }
  if (kind === 0) return unpack(5, 6);
  if (kind === 1) return unpack(6, 5);
  return unpack(7, 4);
};

const decodeSteim = (view: DataView, offset: number, length: number, count: number, steim: 1 | 2): Int32Array => {
  const out = new Int32Array(count);
  const differences: number[] = [];
  let first = 0;
  const frames = Math.floor(length / 64);
  for (let frame = 0; frame < frames; frame += 1) {
    const base = offset + frame * 64;
    const codes = view.getUint32(base);
    for (let slot = 1; slot < 16; slot += 1) {
      const word = view.getUint32(base + slot * 4);
      const code = (codes >>> (30 - slot * 2)) & 3;
      if (frame === 0 && slot === 1) first = word | 0;
      if (code === 0) continue;
      differences.push(...differencesOf(word, code, steim));
    }
  }
  if (count === 0) return out;
  out[0] = first;
  for (let index = 1; index < count; index += 1) out[index] = (out[index - 1]! + (differences[index] ?? 0)) | 0;
  return out;
};

const startOf = (view: DataView, at: number): number =>
  Date.UTC(view.getUint16(at), 0, view.getUint16(at + 2), view.getUint8(at + 4), view.getUint8(at + 5), view.getUint8(at + 6)) +
  view.getUint16(at + 8) / 10;

export const readMiniseed = (file: Uint8Array): Trace => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const pieces: Array<{ startMs: number; samples: Int32Array; sampleRate: number }> = [];
  let at = 0;
  while (at + 48 <= file.length) {
    const count = view.getUint16(at + 30);
    const factor = view.getInt16(at + 32);
    const multiplier = view.getInt16(at + 34);
    const rate = (factor > 0 ? factor : -1 / factor) * (multiplier > 0 ? multiplier : -1 / multiplier);
    const dataAt = view.getUint16(at + 44);
    let block = view.getUint16(at + 46);
    let encoding = 11;
    let size = 512;
    while (block !== 0) {
      const kind = view.getUint16(at + block);
      if (kind === 1000) {
        encoding = view.getUint8(at + block + 4);
        size = 2 ** view.getUint8(at + block + 6);
      }
      block = view.getUint16(at + block + 2);
    }
    if (encoding !== 10 && encoding !== 11) throw new Error("この符号化には対応していません: " + String(encoding));
    if (count > 0) {
      pieces.push({
        startMs: startOf(view, at + 20),
        samples: decodeSteim(view, at + dataAt, size - dataAt, count, encoding === 10 ? 1 : 2),
        sampleRate: rate,
      });
    }
    at += size;
  }
  const ordered = pieces.toSorted((one, other) => one.startMs - other.startMs);
  const head = ordered[0];
  const last = ordered.at(-1);
  if (head === undefined || last === undefined) throw new Error("記録がありません");
  const length = Math.round(((last.startMs - head.startMs) / 1000) * head.sampleRate) + last.samples.length;
  const samples = new Float64Array(length);
  for (const piece of ordered) {
    const position = Math.round(((piece.startMs - head.startMs) / 1000) * head.sampleRate);
    for (let index = 0; index < piece.samples.length && position + index < length; index += 1) {
      samples[position + index] = piece.samples[index]!;
    }
  }
  return { startMs: head.startMs, sampleRate: head.sampleRate, samples };
};
