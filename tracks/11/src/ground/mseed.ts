export type Segment = { startMs: number; rate: number; samples: Int32Array };

const signed = (v: number, bits: number) => (v & (1 << (bits - 1)) ? v - 2 ** bits : v);

function steim(view: DataView, offset: number, end: number, count: number, version: 1 | 2) {
  const diffs: number[] = [];
  let first = 0;
  for (let frame = 0, p = offset; p + 64 <= end && diffs.length < count; frame++, p += 64) {
    const control = view.getUint32(p);
    for (let w = 1; w < 16; w++) {
      const at = p + w * 4;
      const c = (control >>> (30 - w * 2)) & 3;
      if (frame === 0 && w === 1) {
        first = view.getInt32(at);
        continue;
      }
      if (frame === 0 && w === 2) continue;
      if (c === 0) continue;
      if (c === 1) {
        for (let k = 0; k < 4; k++) diffs.push(view.getInt8(at + k));
        continue;
      }
      if (version === 1) {
        if (c === 2) diffs.push(view.getInt16(at), view.getInt16(at + 2));
        else diffs.push(view.getInt32(at));
        continue;
      }
      const word = view.getUint32(at);
      const d = word >>> 30;
      const [n, bits] =
        c === 2
          ? ([[0, 0], [1, 30], [2, 15], [3, 10]] as const)[d]
          : ([[5, 6], [6, 5], [7, 4], [0, 0]] as const)[d];
      for (let k = n - 1; k >= 0; k--) diffs.push(signed(Math.floor(word / 2 ** (k * bits)) % 2 ** bits, bits));
    }
  }
  const out = new Int32Array(count);
  let x = first;
  for (let i = 0; i < count; i++) {
    if (i > 0) x += diffs[i] ?? 0;
    out[i] = x;
  }
  return out;
}

export function readMseed(buf: Buffer): Segment[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const records: Segment[] = [];
  let p = 0;
  while (p + 48 <= buf.length) {
    const year = view.getUint16(p + 20);
    const doy = view.getUint16(p + 22);
    const start =
      Date.UTC(year, 0, 1) +
      (doy - 1) * 86400000 +
      view.getUint8(p + 24) * 3600000 +
      view.getUint8(p + 25) * 60000 +
      view.getUint8(p + 26) * 1000 +
      view.getUint16(p + 28) / 10;
    const count = view.getUint16(p + 30);
    const factor = view.getInt16(p + 32);
    const mult = view.getInt16(p + 34);
    const rate = (factor > 0 ? factor : -1 / factor) * (mult > 0 ? mult : -1 / mult);
    const dataAt = view.getUint16(p + 44);
    let b = view.getUint16(p + 46);
    let encoding = 11;
    let length = 512;
    while (b) {
      if (view.getUint16(p + b) === 1000) {
        encoding = view.getUint8(p + b + 4);
        length = 2 ** view.getUint8(p + b + 6);
      }
      const next = view.getUint16(p + b + 2);
      if (!next || next <= b) break;
      b = next;
    }
    if (count > 0) {
      if (encoding !== 10 && encoding !== 11) throw new Error("unsupported miniSEED encoding " + encoding);
      records.push({ startMs: start, rate, samples: steim(view, p + dataAt, p + length, count, encoding === 10 ? 1 : 2) });
    }
    p += length;
  }
  records.sort((a, b2) => a.startMs - b2.startMs);
  const merged: { startMs: number; rate: number; parts: Int32Array[]; n: number }[] = [];
  for (const r of records) {
    const last = merged.at(-1);
    if (last && Math.abs(last.startMs + (last.n / last.rate) * 1000 - r.startMs) < 500 / r.rate) {
      last.parts.push(r.samples);
      last.n += r.samples.length;
    } else merged.push({ startMs: r.startMs, rate: r.rate, parts: [r.samples], n: r.samples.length });
  }
  return merged.map((m) => {
    const samples = new Int32Array(m.n);
    let o = 0;
    for (const s of m.parts) {
      samples.set(s, o);
      o += s.length;
    }
    return { startMs: m.startMs, rate: m.rate, samples };
  });
}
