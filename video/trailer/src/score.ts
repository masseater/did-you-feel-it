export type Hit = { sec: number; long: number; vel: number; midi: number; tag: string };

export type Row = {
  track: number;
  title: string;
  bpm: number;
  step: number;
  from: number;
  knock: number;
  drop: number;
  end: number;
  until: number;
  wait: number;
  parts: Record<string, Hit[]>;
};

export type Note = { track: number; words: Array<[string, number]> };

export type Sung = Note & { until: number };

export type Extra = { kind: string; at: number; until: number; words?: number[]; written?: number };

type Head = {
  seconds: number;
  waveRate: number;
  waveCount: number;
  overviewCount: number;
  forceRate: number;
  forceCount: number;
  tags: string[];
  extras?: Extra[];
  notes?: Note[];
  sung?: Sung[];
  rows: Array<Omit<Row, "parts"> & { parts: Array<[string, number]> }>;
};

export class Score {
  readonly seconds: number;
  readonly rows: Row[];
  readonly extras: Extra[];
  readonly notes: Note[];
  readonly sung: Sung[];
  readonly overview: Uint8Array;
  readonly head: Record<string, unknown>;
  private readonly low: Int8Array;
  private readonly force: Uint8Array;
  private readonly rate: number;
  private readonly forceRate: number;

  constructor(buffer: ArrayBuffer) {
    const size = new DataView(buffer).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Head;
    this.head = head;
    this.seconds = head.seconds;
    this.extras = head.extras ?? [];
    this.notes = head.notes ?? [];
    this.sung = head.sung ?? [];
    this.rate = head.waveRate;
    this.forceRate = head.forceRate;
    const total = head.rows.reduce((sum, row) => sum + row.parts.reduce((count, part) => count + part[1], 0), 0);
    let place = Math.ceil((4 + size) / 4) * 4;
    const secs = new Float32Array(buffer, place, total);
    const longs = new Float32Array(buffer, (place += total * 4), total);
    const vels = new Uint8Array(buffer, (place += total * 4), total);
    const midis = new Uint8Array(buffer, (place += total), total);
    const tags = new Uint8Array(buffer, (place += total), total);
    this.overview = new Uint8Array(buffer, (place += total), head.overviewCount);
    this.force = new Uint8Array(buffer, (place += head.overviewCount), head.forceCount);
    this.low = new Int8Array(buffer, place + head.forceCount, head.waveCount);
    let index = 0;
    this.rows = head.rows.map((row) => ({
      ...row,
      parts: Object.fromEntries(
        row.parts.map(([name, count]) => {
          const hits = Array.from({ length: count }, (): Hit => {
            const hit = { sec: secs[index]!, long: longs[index]!, vel: vels[index]! / 255, midi: midis[index]!, tag: head.tags[tags[index]!]! };
            index++;
            return hit;
          });
          return [name, hits];
        }),
      ),
    }));
  }

  hits(row: Row, parts: string[], options: { from?: number; to?: number; tag?: string } = {}) {
    const { from = -Infinity, to = Infinity, tag } = options;
    return parts
      .flatMap((part) => row.parts[part] ?? [])
      .filter((hit) => hit.sec >= from - 1e-3 && hit.sec < to - 1e-3 && (tag === undefined || hit.tag === tag))
      .sort((a, b) => a.sec - b.sec);
  }

  loud(sec: number) {
    const place = Math.max(0, sec * this.forceRate - 0.5);
    const low = Math.floor(place);
    const mix = place - low;
    return (((this.force[low] ?? 0) * (1 - mix) + (this.force[low + 1] ?? 0) * mix) / 255) ** 2;
  }

  wave(sec: number) {
    const place = sec * this.rate;
    const low = Math.floor(place);
    const mix = place - low;
    return ((this.low[low] ?? 0) * (1 - mix) + (this.low[low + 1] ?? 0) * mix) / 127;
  }
}

export const tonics = (score: Score) => {
  const last = score.rows.at(-1)!;
  return [...new Set(score.hits(last, ["pile"], { from: last.from - 0.02, to: last.drop - 1 }).map((hit) => Math.round(hit.sec * 1e3) / 1e3))].slice(0, 12);
};
