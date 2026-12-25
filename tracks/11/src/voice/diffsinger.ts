import { readFileSync } from "node:fs";
import { join } from "node:path";
import ort from "onnxruntime-node";
import { parse } from "yaml";

export type SungNote = {
  at: number;
  dur: number;
  midi: number;
  ph: string[] | null;
  gender?: number;
  velocity?: number;
  tension?: number;
  breath?: number;
  settle?: number;
};

export type Style = {
  gender?: number;
  tension?: number;
  breath?: number;
  velocity?: number;
  expr?: number;
  consonants?: Record<string, number>;
};

export type Phone = { ph: string; at: number; dur: number };

export type SungPhrase = {
  startSec: number;
  audio: Float32Array;
  phones: Phone[];
  midiCurve: Float32Array;
  frameSec: number;
};

export const VOICE_RATE = 44100;
const HOP = 512;
const FRAME = HOP / VOICE_RATE;
const HEAD = 9;
const TAIL = 9;
const HIDDEN = 384;
const SETTLE_HZ = 5.8;
const SETTLE_AFTER = 0.07;
const SETTLE_TURNS = 7;

const i64 = (a: number[]) => BigInt64Array.from(a, (v) => BigInt(v));
const f32 = (data: Float32Array, dims: number[]) => new ort.Tensor("float32", data, dims);
const int = (data: number[], dims: number[]) => new ort.Tensor("int64", i64(data), dims);
const filled = (n: number, v: number) => new Float32Array(n).fill(v);

export class Singer {
  private sessions = new Map<string, Promise<ort.InferenceSession>>();
  private tokensAcoustic: Record<string, number>;
  private tokensVariance: Record<string, number>;
  private languages: Record<string, number>;
  private vowels: Set<string>;
  private embed: { acoustic: Float32Array; dur: Float32Array; pitch: Float32Array; variance: Float32Array };
  private root: string;
  private threads: number;
  readonly dict: Map<string, string[]>;

  constructor(root: string, threads = 4) {
    this.root = root;
    this.threads = threads;
    const json = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8"));
    this.tokensAcoustic = json("files/phonemes.json");
    this.tokensVariance = json("files/phonemes-variance.json");
    this.languages = json("files/languages.json");
    const emb = (p: string) => {
      const b = readFileSync(join(root, p));
      return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    };
    this.embed = {
      acoustic: emb("embeds/chiaki.emb"),
      dur: emb("dsdur/embeds/chiaki.emb"),
      pitch: emb("dspitch/embeds/chiaki.emb"),
      variance: emb("dsvariance/embeds/chiaki.emb"),
    };
    const ja = parse(readFileSync(join(root, "dsdur/dsdict-ja.yaml"), "utf8")) as {
      entries: { grapheme: string; phonemes: string[] }[];
      symbols: { symbol: string; type: string }[];
    };
    this.dict = new Map(ja.entries.map((e) => [String(e.grapheme), e.phonemes]));
    this.vowels = new Set(ja.symbols.filter((s) => s.type === "vowel").map((s) => s.symbol));
  }

  private session(p: string) {
    let s = this.sessions.get(p);
    if (!s) {
      s = ort.InferenceSession.create(join(this.root, p), {
        logSeverityLevel: 3,
        intraOpNumThreads: this.threads,
        interOpNumThreads: 1,
      });
      this.sessions.set(p, s);
    }
    return s;
  }

  isVowel(ph: string) {
    return this.vowels.has(ph);
  }

  private spread(e: Float32Array, n: number) {
    const out = new Float32Array(n * HIDDEN);
    for (let i = 0; i < n; i++) out.set(e, i * HIDDEN);
    return f32(out, [1, n, HIDDEN]);
  }

  private lang(ph: string[]) {
    return ph.map((p) => (p.includes("/") ? (this.languages[p.split("/")[0]] ?? 0) : 0));
  }

  private tok(ph: string[], map: Record<string, number>) {
    return ph.map((p) => {
      const id = map[p];
      if (id === undefined) throw new Error(`unknown phoneme ${p}`);
      return id;
    });
  }

  private async durations(notes: SungNote[], style: Style): Promise<Phone[]> {
    type Group = { at: number; tone: number; ph: string[] };
    const groups: Group[] = [{ at: notes[0].at - 0.5, tone: notes[0].midi, ph: ["SP"] }];
    for (const n of notes) {
      if (!n.ph) continue;
      const vowel = n.ph.findIndex((p) => this.isVowel(p));
      const start = vowel < 0 ? 0 : vowel;
      groups.at(-1)!.ph.push(...n.ph.slice(0, start));
      groups.push({ at: n.at, tone: n.midi, ph: n.ph.slice(start) });
    }
    const end = notes.at(-1)!.at + notes.at(-1)!.dur;
    const bounds = [...groups.map((g) => g.at), end];
    const ph = groups.flatMap((g) => g.ph);
    const wordDur = groups.map((_, i) => Math.round(bounds[i + 1] / FRAME) - Math.round(bounds[i] / FRAME));
    const lin = await (await this.session("files/linguistic-dur.onnx")).run({
      tokens: int(this.tok(ph, this.tokensVariance), [1, ph.length]),
      languages: int(this.lang(ph), [1, ph.length]),
      word_div: int(groups.map((g) => g.ph.length), [1, groups.length]),
      word_dur: int(wordDur, [1, groups.length]),
    });
    const dur = await (await this.session("files/dur.onnx")).run({
      encoder_out: lin.encoder_out,
      x_masks: lin.x_masks,
      ph_midi: int(groups.flatMap((g) => g.ph.map(() => Math.round(g.tone))), [1, ph.length]),
      spk_embed: this.spread(this.embed.dur, ph.length),
    });
    const pred = Array.from(dur.ph_dur_pred.data as Float32Array, (v) => Math.max(v, 0.5) * FRAME);
    const phones: Phone[] = [];
    let k = 0;
    groups.forEach((g, gi) => {
      const own = pred.slice(k, k + g.ph.length);
      k += g.ph.length;
      for (let i = 0; i < g.ph.length; i++) own[i] *= style.consonants?.[g.ph[i].split("/").at(-1)!] ?? 1;
      const stop = bounds[gi + 1];
      if (gi === 0) {
        let t = stop;
        const lead: Phone[] = [];
        for (let i = g.ph.length - 1; i >= 1; i--) {
          t -= own[i];
          lead.unshift({ ph: g.ph[i], at: t, dur: own[i] });
        }
        phones.push(...lead);
        return;
      }
      const total = stop - g.at;
      const tail = own.slice(1).reduce((a, b) => a + b, 0);
      const maxTail = total * 0.62;
      const scale = tail > maxTail ? maxTail / tail : 1;
      const lens = own.map((v, i) => (i === 0 ? 0 : v * scale));
      lens[0] = total - lens.reduce((a, b) => a + b, 0);
      let t = g.at;
      g.ph.forEach((p, i) => {
        phones.push({ ph: p, at: t, dur: lens[i] });
        t += lens[i];
      });
    });
    return phones;
  }

  async sing(notes: SungNote[], style: Style = {}): Promise<SungPhrase> {
    const phones = await this.durations(notes, style);
    const end = notes.at(-1)!.at + notes.at(-1)!.dur;
    const f0 = Math.round(phones[0].at / FRAME) - HEAD;
    const edge = (t: number) => Math.round(t / FRAME) - f0;
    const starts = phones.map((p) => edge(p.at));
    for (let i = 1; i < starts.length; i++) starts[i] = Math.max(starts[i], starts[i - 1] + 1);
    const endFrame = Math.max(edge(end), starts.at(-1)! + 1);
    const total = endFrame + TAIL;
    const phDur = [starts[0], ...starts.map((s, i) => (starts[i + 1] ?? endFrame) - s), TAIL];
    const ph = ["SP", ...phones.map((p) => p.ph), "SP"];
    const tv = int(this.tok(ph, this.tokensVariance), [1, ph.length]);
    const lang = int(this.lang(ph), [1, ph.length]);
    const pd = int(phDur, [1, ph.length]);

    const noteMidi: number[] = [notes[0].midi];
    const noteDur: number[] = [edge(notes[0].at)];
    notes.forEach((n, i) => {
      noteMidi.push(n.midi);
      noteDur.push(edge(notes[i + 1]?.at ?? n.at + n.dur) - edge(n.at));
    });
    noteDur[noteDur.length - 1] += total - noteDur.reduce((a, b) => a + b, 0);

    const all = (n: number) => new ort.Tensor("bool", new Uint8Array(n).fill(1), [1, n]);
    const linP = await (await this.session("files/linguistic-pitch.onnx")).run({ tokens: tv, languages: lang, ph_dur: pd });
    const pitch = await (await this.session("files/pitch.onnx")).run({
      encoder_out: linP.encoder_out,
      ph_dur: pd,
      note_midi: f32(Float32Array.from(noteMidi), [1, noteMidi.length]),
      note_dur: int(noteDur, [1, noteDur.length]),
      pitch: f32(filled(total, 60), [1, total]),
      expr: f32(filled(total, style.expr ?? 1), [1, total]),
      retake: all(total),
      spk_embed: this.spread(this.embed.pitch, total),
      steps: new ort.Tensor("int64", i64([10]), []),
    });
    const midiCurve = Float32Array.from(pitch.pitch_pred.data as Float32Array);
    for (const note of notes) {
      if (note.settle === undefined) continue;
      const from = note.at + SETTLE_AFTER;
      const until = note.at + note.dur - 0.05;
      for (let frame = Math.max(0, edge(from)); frame < Math.min(total, edge(until)); frame += 1) {
        const sec = (frame + f0) * FRAME - from;
        const turns = Math.max(0, sec) * SETTLE_HZ;
        const swing = turns > SETTLE_TURNS ? 0 : note.settle * 2 ** -turns * Math.sin(2 * Math.PI * turns);
        const held = Math.min(1, Math.max(0, sec / 0.03), Math.max(0, (until - note.at - SETTLE_AFTER - sec) / 0.04));
        midiCurve[frame] = midiCurve[frame]! + (note.midi + swing - midiCurve[frame]!) * held;
      }
    }

    const linV = await (await this.session("files/linguistic-variance.onnx")).run({ tokens: tv, languages: lang, ph_dur: pd });
    const variance = await (await this.session("files/variance.onnx")).run({
      encoder_out: linV.encoder_out,
      ph_dur: pd,
      pitch: f32(midiCurve, [1, total]),
      breathiness: f32(filled(total, 0), [1, total]),
      tension: f32(filled(total, 0), [1, total]),
      retake: new ort.Tensor("bool", new Uint8Array(total * 2).fill(1), [1, total, 2]),
      spk_embed: this.spread(this.embed.variance, total),
      steps: new ort.Tensor("int64", i64([40]), []),
    });

    const perNote = (get: (n: SungNote) => number | undefined, base: number) => {
      const c = filled(total, base);
      notes.forEach((n, i) => {
        const v = get(n);
        if (v === undefined) return;
        const a = i === 0 ? 0 : edge(n.at);
        const b = notes[i + 1] ? edge(notes[i + 1].at) : total;
        for (let q = a; q < b; q++) c[q] = v;
      });
      const s = Float32Array.from(c);
      for (let q = 0; q < total; q++) {
        let acc = 0;
        for (let j = -3; j <= 3; j++) acc += s[Math.min(total - 1, Math.max(0, q + j))];
        c[q] = acc / 7;
      }
      return c;
    };
    const tenAdd = perNote((n) => n.tension, style.tension ?? 0);
    const breAdd = perNote((n) => n.breath, style.breath ?? 0);
    const tension = Float32Array.from(variance.tension_pred.data as Float32Array, (v, i) => v + (tenAdd[i] * 5) / 100);
    const breath = Float32Array.from(variance.breathiness_pred.data as Float32Array, (v, i) =>
      Math.min(v + (breAdd[i] * 12) / 100, 0),
    );
    const gender = perNote((n) => n.gender, style.gender ?? 0).map((x) => (x < 0 ? (-x * 12) / 5 / 100 : -x / 100));
    const velocity = perNote((n) => n.velocity, style.velocity ?? 100).map((v) => 2 ** ((v - 100) / 100));
    const hz = midiCurve.map((m) => 440 * 2 ** ((m - 69) / 12));

    const ac = await (await this.session("files/acoustic.onnx")).run({
      tokens: int(this.tok(ph, this.tokensAcoustic), [1, ph.length]),
      languages: lang,
      durations: pd,
      f0: f32(hz, [1, total]),
      tension: f32(tension, [1, total]),
      breathiness: f32(breath, [1, total]),
      gender: f32(gender, [1, total]),
      velocity: f32(velocity, [1, total]),
      spk_embed: this.spread(this.embed.acoustic, total),
      depth: new ort.Tensor("float32", Float32Array.from([0.3]), []),
      steps: new ort.Tensor("int64", i64([20]), []),
    });
    const wav = await (await this.session("dsvocoder/chiaki_vocoder_2026.12.2.onnx")).run({ mel: ac.mel, f0: f32(hz, [1, total]) });
    return {
      startSec: f0 * FRAME,
      audio: Float32Array.from(wav.waveform.data as Float32Array),
      phones,
      midiCurve,
      frameSec: FRAME,
    };
  }
}
