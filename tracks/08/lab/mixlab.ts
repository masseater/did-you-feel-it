import { mkdirSync, openSync, readSync, statSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { db, eq, loudness, mixInto, scale, SR, stereo, truePeak, writeWav, clip, compress, transient, highpass, type Stereo, type EqMove } from "../../../common/src/index.ts";
import { master, type MasterOptions } from "../../../common/src/master.ts";
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const C = join(ROOT, ".cache") + "/";
const E = JSON.parse(readFileSync(join(ROOT, "out/events.json"), "utf8"));
const BAR = (60 / E.bpm) * 4;
export const slice = (path: string, a: number, b: number): Stereo => {
  const size = statSync(path).size, n = size / 8, from = Math.round(a * BAR * SR), len = Math.min(n - from, Math.round((b - a) * BAR * SR));
  const f = openSync(path, "r"), left = new Float32Array(len), right = new Float32Array(len);
  readSync(f, new Uint8Array(left.buffer), 0, len * 4, from * 4);
  readSync(f, new Uint8Array(right.buffer), 0, len * 4, (n + from) * 4);
  return { left, right };
};
export type Change = { gain?: number; kick?: number; snare?: number; release?: number; eq?: EqMove[]; fx?: (audio: Stereo) => Stereo };
export type Variant = { stems?: Record<string, Change>; master?: Partial<MasterOptions>; extra?: Stereo[] };
const ducked = (length: number, a: number, part: string, depth: number, release: number): Float32Array => {
  const out = new Float32Array(length);
  const at = Math.round(0.002 * SR), hold = Math.round(0.022 * SR), rel = Math.round(release * SR);
  for (const ev of E.parts[part].events) {
    const s = Math.round((ev.sec - a * BAR) * SR) - 72;
    for (let i = 0; i < at + hold + rel; i++) {
      const p = s + i; if (p < 0 || p >= length) continue;
      const v = -depth * Math.min(1, ev.vel) * (i < at ? i / at : i < at + hold ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - at - hold)) / rel));
      if (v < out[p]!) out[p] = v;
    }
  }
  return out;
};
const BASE: MasterOptions = { lufs: -8, clipOverDb: 0, clipSoftness: 0.15, eq: [{ kind: "highShelf", hz: 5200, db: 0.8 }, { kind: "bell", hz: 75, db: 1, q: 1 }] };
export const render = (a: number, b: number, variants: Record<string, Variant>, target?: number): void => {
  const names = [...readdirSync(C + "stem").map((n) => "stem/" + n), ...readdirSync(C + "return").map((n) => "return/" + n)];
  const stems = new Map(names.map((n) => [n.split("/")[1]!.replace(".f32", ""), slice(C + n, a, b)]));
  const length = [...stems.values()][0]!.left.length;
  let goal = target;
  for (const [name, variant] of Object.entries(variants)) {
    const pre = stereo(length);
    for (const [stem, audio] of stems) {
      const change = { ...(variant.stems?.["*"] ?? {}), ...(variant.stems?.[stem] ?? {}) };
      let now = audio;
      if (change.gain !== undefined && change.gain < -90) continue;
      if (change.eq !== undefined) now = eq(now, change.eq);
      if (change.fx !== undefined) now = change.fx(now);
      if (change.kick !== undefined || change.snare !== undefined) {
        const k = ducked(length, a, "kick", change.kick ?? 0, change.release ?? 0.07), s = ducked(length, a, "snare", change.snare ?? 0, change.release ?? 0.07);
        now = scale(now, k.map((v, i) => db(Math.min(v, s[i]!))));
      }
      mixInto(pre, now, 0, { gain: db(change.gain ?? 0) });
    }
    for (const audio of variant.extra ?? []) mixInto(pre, audio, 0);
    if (goal === undefined) {
      goal = loudness(slice2(a, b)).integrated;
      console.log("target LUFS " + goal.toFixed(2));
    }
    const done = master(pre, { ...BASE, ...variant.master, lufs: goal });
    mkdirSync(C + "mix", { recursive: true });
    writeWav(C + "mix/" + name + ".wav", done.audio, 16);
    console.log(name.padEnd(14), "push", done.gainDb.toFixed(1), "tp", (20 * Math.log10(truePeak(done.audio))).toFixed(1));
  }
};
import { readAudio } from "../../../common/src/index.ts";
const slice2 = (a: number, b: number): Stereo => {
  const whole = readAudio(C + "draft.wav");
  const s = Math.round(a * BAR * SR), e = Math.round(b * BAR * SR);
  return { left: whole.left.slice(s, e), right: whole.right.slice(s, e) };
};
