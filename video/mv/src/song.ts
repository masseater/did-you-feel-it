export type Hit = { sec: number; long: number; vel: number; midi: number; tag: string; bar: number; step: number };
export type Section = { name: string; bar: number; bars: number; sec: number };

type Head = {
  edition: string;
  bpm: number;
  seconds: number;
  sections: Section[];
  bars: number;
  tags: string[];
  waveRate: number;
  record: { rate: number; songSec: number; recordSec: number; speed: number; count: number };
  parts: Array<{ name: string; count: number }>;
  waveCount: number;
  overviewCount: number;
};

export class Song {
  readonly edition: string;
  readonly bpm: number;
  readonly seconds: number;
  readonly bars: number;
  readonly sections: Section[];
  readonly parts: Record<string, Hit[]> = {};
  readonly overview: Uint8Array;
  readonly beat: number;
  readonly bar: number;
  readonly step: number;
  readonly record: Head["record"];
  private readonly low: Int8Array;
  private readonly quake: Int8Array;
  private readonly lowRate: number;

  constructor(buffer: ArrayBuffer) {
    const size = new DataView(buffer).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Head;
    this.edition = head.edition;
    this.bpm = head.bpm;
    this.seconds = head.seconds;
    this.bars = head.bars;
    this.sections = head.sections;
    this.beat = 60 / head.bpm;
    this.bar = this.beat * 4;
    this.step = this.beat / 4;
    this.record = head.record;
    this.lowRate = head.waveRate;
    let place = Math.ceil((4 + size) / 4) * 4;
    const total = head.parts.reduce((sum, part) => sum + part.count, 0);
    const secs = new Float32Array(buffer, place, total);
    place += total * 4;
    const longs = new Float32Array(buffer, place, total);
    place += total * 4;
    const vels = new Uint8Array(buffer, place, total);
    place += total;
    const midis = new Uint8Array(buffer, place, total);
    place += total;
    const kinds = new Uint8Array(buffer, place, total);
    place += total;
    this.overview = new Uint8Array(buffer, place, head.overviewCount);
    place += head.overviewCount;
    this.low = new Int8Array(buffer, place, head.waveCount);
    place += head.waveCount;
    this.quake = new Int8Array(buffer, place, head.record.count);
    let index = 0;
    for (const part of head.parts) {
      const hits: Hit[] = [];
      for (let count = 0; count < part.count; count++, index++) {
        const sec = secs[index]!;
        const bar = Math.floor(sec / this.bar + 1e-4);
        hits.push({ sec, long: longs[index]!, vel: vels[index]! / 255, midi: midis[index]!, tag: head.tags[kinds[index]!]!, bar, step: (sec - bar * this.bar) / this.step });
      }
      this.parts[part.name] = hits;
    }
  }

  at(bar: number, step = 0) {
    return bar * this.bar + step * this.step;
  }

  section(name: string) {
    const index = this.sections.findIndex((section) => section.name === name);
    if (index < 0) throw new Error("section " + name);
    const section = this.sections[index]!;
    return { ...section, from: section.sec, to: this.sections[index + 1]?.sec ?? this.seconds, end: section.bar + section.bars };
  }

  hits(part: string, options: { from?: number; to?: number; tag?: string } = {}) {
    const { from = -1, to = Infinity, tag } = options;
    const found = this.parts[part];
    if (!found) throw new Error("part " + part);
    return found.filter((hit) => hit.sec >= from - 1e-3 && hit.sec < to - 1e-3 && (tag === undefined || hit.tag === tag));
  }

  wave(sec: number) {
    const place = sec * this.lowRate;
    const low = Math.floor(place);
    const mix = place - low;
    return ((this.low[low] ?? 0) * (1 - mix) + (this.low[low + 1] ?? 0) * mix) / 127;
  }

  tremor(sec: number) {
    const { rate, songSec, recordSec, speed, count } = this.record;
    const place = (recordSec + (sec - songSec) * speed) * rate;
    const low = Math.floor(place);
    if (low < 0 || low + 1 >= count) return 0;
    const mix = place - low;
    const value = (this.quake[low]! * (1 - mix) + this.quake[low + 1]! * mix) / 127;
    return Math.sign(value) * value * value;
  }
}
