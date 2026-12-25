import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname } from "node:path";
import { random, SR, type Stereo } from "./core.ts";

type Format = { code: number; channels: number; sampleRate: number; bits: number };

const readSample = (view: DataView, format: Format, position: number): number => {
  if (format.code === 3) {
    return format.bits === 64 ? view.getFloat64(position, true) : view.getFloat32(position, true);
  }
  if (format.bits === 8) return (view.getUint8(position) - 128) / 128;
  if (format.bits === 16) return view.getInt16(position, true) / 32768;
  if (format.bits === 24) {
    return (view.getUint16(position, true) | (view.getInt8(position + 2) << 16)) / 8388608;
  }
  return view.getInt32(position, true) / 2147483648;
};

export const readWav = (path: string): Stereo & { sampleRate: number } => {
  const file = readFileSync(path);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const tag = (offset: number): string => file.toString("latin1", offset, offset + 4);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("WAV ではありません: " + path);
  let offset = 12;
  let format: Format = { code: 1, channels: 2, sampleRate: SR, bits: 16 };
  while (offset + 8 <= file.length) {
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (tag(offset) === "fmt ") {
      const code = view.getUint16(body, true);
      format = {
        code: code === 0xfffe ? view.getUint16(body + 24, true) : code,
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    }
    if (tag(offset) === "data") {
      const bytes = format.bits / 8;
      const stride = bytes * format.channels;
      const frames = Math.floor(Math.min(size, file.length - body) / stride);
      const left = new Float32Array(frames);
      for (let frame = 0; frame < frames; frame += 1) left[frame] = readSample(view, format, body + frame * stride);
      if (format.channels === 1) return { left, right: left.slice(), sampleRate: format.sampleRate };
      const right = new Float32Array(frames);
      for (let frame = 0; frame < frames; frame += 1) {
        right[frame] = readSample(view, format, body + frame * stride + bytes);
      }
      return { left, right, sampleRate: format.sampleRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error("音声データがありません: " + path);
};

export const readAudio = (path: string): Stereo => {
  if (extname(path).toLowerCase() === ".wav") {
    const audio = readWav(path);
    if (audio.sampleRate === SR) return { left: audio.left, right: audio.right };
  }
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-af", "aresample=48000:resampler=soxr:precision=28", "-"],
    { maxBuffer: 2 ** 31 - 1 },
  );
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const frames = samples.length / 2;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    left[frame] = samples[frame * 2]!;
    right[frame] = samples[frame * 2 + 1]!;
  }
  return { left, right };
};

export const writeWav = (path: string, audio: Stereo, bits: 16 | 24 | 32 = 24): void => {
  const frames = audio.left.length;
  const bytes = bits / 8;
  const file = Buffer.alloc(44 + frames * 2 * bytes);
  file.write("RIFF", 0, "latin1");
  file.writeUInt32LE(file.length - 8, 4);
  file.write("WAVEfmt ", 8, "latin1");
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(bits === 32 ? 3 : 1, 20);
  file.writeUInt16LE(2, 22);
  file.writeUInt32LE(SR, 24);
  file.writeUInt32LE(SR * 2 * bytes, 28);
  file.writeUInt16LE(2 * bytes, 32);
  file.writeUInt16LE(bits, 34);
  file.write("data", 36, "latin1");
  file.writeUInt32LE(frames * 2 * bytes, 40);
  const noise = random("dither");
  const full = 2 ** (bits - 1);
  const write = (value: number, offset: number): void => {
    if (bits === 32) {
      file.writeFloatLE(value, offset);
      return;
    }
    const dithered = Math.round(value * full + noise.next() - noise.next());
    file.writeIntLE(Math.max(-full, Math.min(full - 1, dithered)), offset, bytes);
  };
  for (let frame = 0; frame < frames; frame += 1) {
    const base = 44 + frame * 2 * bytes;
    write(audio.left[frame]!, base);
    write(audio.right[frame]!, base + bytes);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, file);
};

export const readRaw = (path: string): Stereo => {
  const file = readFileSync(path);
  const all = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const half = all.length / 2;
  return { left: all.slice(0, half), right: all.slice(half) };
};

export const writeRaw = (path: string, audio: Stereo): void => {
  const bytes = (channel: Float32Array): Buffer =>
    Buffer.from(channel.buffer, channel.byteOffset, channel.byteLength);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([bytes(audio.left), bytes(audio.right)]));
};
