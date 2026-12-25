import { noteName, SR, STEPS_PER_BAR, toDb, toMono, type Stereo } from "./core.ts";
import { bandLevels, correlation, loudness, sideBelow, truePeak } from "./measure.ts";
import { checkHand } from "./hand-check.ts";
import { faithful, type Mp3 } from "./mp3.ts";
import type { Grid, Hit, Note } from "./score.ts";
import type { Part, Song } from "./song.ts";
import { ticksOf } from "./tick.ts";

export type Item = { name: string; ok: boolean; value: string };

export type Report = {
  track: number;
  title: string;
  pass: boolean;
  items: Item[];
  loudness: { integrated: number; shortTermMax: number; momentaryMax: number; truePeakDb: number; masterGainDb: number };
  stemTrimDb: number;
  sections: Array<{ name: string; sec: number; lufs: number; bands: Record<string, number> }>;
  timing: Array<{ part: string; hits: number; found: number; medianMs: number; jitterMs: number }>;
  clashes: Array<{ sec: number; first: string; second: string; allowed: boolean }>;
  offGrid: Array<{ part: string; count: number }>;
  lines: string[];
};

type Input = {
  song: Song;
  grid: Grid;
  premaster: Stereo;
  master: Stereo;
  part: (name: string) => Stereo;
  stem: (name: string) => Stereo;
  masterGainDb: number;
  mp3?: Mp3;
  stemTrimDb?: number;
};

const DROP_RANGE: Record<string, readonly [number, number]> = {
  sub: [-12, -1.5],
  bass: [-13, -2.5],
  lowMid: [-15, -5],
  mid: [-19, -5.5],
  highMid: [-21, -7],
  presence: [-24, -11],
  air: [-27, -10],
};

const isNote = (event: Hit | Note): event is Note => "midi" in event;

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((first, second) => first - second);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const onsetOf = (mono: Float32Array, expected: number): number | undefined => {
  const hop = 24;
  const from = expected - 720;
  const count = 110;
  const energy = new Float64Array(count);
  for (let cell = 0; cell < count; cell += 1) {
    let total = 1e-12;
    for (let index = 0; index < hop * 2; index += 1) total += (mono[from + cell * hop + index] ?? 0) ** 2;
    energy[cell] = total;
  }
  let best = -1;
  let rise = 0;
  for (let cell = 2; cell < count; cell += 1) {
    const change = Math.sqrt(energy[cell]!) - Math.sqrt(energy[cell - 2]!);
    if (change > rise) {
      rise = change;
      best = cell;
    }
  }
  if (best < 0 || rise < 1e-4) return undefined;
  return ((from + (best - 1) * hop - expected) / SR) * 1000;
};

const timingOf = (name: string, part: Part, grid: Grid, audio: Stereo): Report["timing"][number] => {
  const mono = toMono(audio);
  const events = (part.events ?? []).toSorted((first, second) => first.step - second.step);
  const spaced = events.filter((event, index) => {
    const before = events[index - 1];
    return before === undefined || grid.sec(event.step - before.step) > 0.03;
  });
  const offsets = spaced
    .map((event) => onsetOf(mono, grid.sample(event.step)))
    .filter((value): value is number => value !== undefined);
  const middle = median(offsets);
  return {
    part: name,
    hits: spaced.length,
    found: offsets.length,
    medianMs: Number(middle.toFixed(2)),
    jitterMs: Number(median(offsets.map((value) => Math.abs(value - middle))).toFixed(2)),
  };
};

const onGrid = (step: number): boolean => {
  const near = (division: number): boolean => Math.abs(step * division - Math.round(step * division)) < 0.02 * division;
  return near(4) || near(3) || near(6);
};

type Sounding = { part: string; from: number; to: number; midi: number };

const soundingNotes = (song: Song, grid: Grid): Sounding[] =>
  Object.entries(song.parts)
    .filter(([, part]) => part.kind === "note" || part.kind === "voice")
    .flatMap(([name, part]) =>
      (part.events ?? []).filter(isNote).map((note) => ({
        part: name,
        from: grid.sec(note.step),
        to: grid.sec(note.step + note.len),
        midi: note.midi + (part.sounding ?? 0),
      })),
    )
    .sort((first, second) => first.from - second.from);

const clashesOf = (song: Song, grid: Grid): Report["clashes"] => {
  const list = soundingNotes(song, grid);
  const found: Report["clashes"] = [];
  list.forEach((first, index) => {
    for (let other = index + 1; other < list.length; other += 1) {
      const second = list[other]!;
      if (second.from >= first.to) break;
      const overlap = Math.min(first.to, second.to) - second.from;
      if (overlap < 0.06) continue;
      const distance = Math.abs(first.midi - second.midi);
      const remainder = distance % 12;
      if (remainder < 0.6 || remainder > 1.4) continue;
      const allowed = (song.allowedClashes ?? []).some(
        ({ parts: [one, two] }) =>
          (one === first.part && two === second.part) || (one === second.part && two === first.part),
      );
      found.push({
        sec: Number(second.from.toFixed(2)),
        first: first.part + " " + noteName(first.midi),
        second: second.part + " " + noteName(second.midi),
        allowed,
      });
    }
  });
  return found;
};

const silentGaps = (audio: Stereo, bodyEnd: number): string[] => {
  const hop = SR / 10;
  const gaps: string[] = [];
  let quiet = 0;
  for (let start = 0; start + hop < bodyEnd; start += hop) {
    let peak = 0;
    for (let index = start; index < start + hop; index += 1) {
      peak = Math.max(peak, Math.abs(audio.left[index]!), Math.abs(audio.right[index]!));
    }
    if (peak < 0.001) {
      quiet += 1;
    } else {
      if (quiet >= 10) gaps.push(((start / hop - quiet) / 10).toFixed(1) + "〜" + (start / hop / 10).toFixed(1) + " 秒");
      quiet = 0;
    }
  }
  return gaps;
};

export const check = (input: Input): Report => {
  const { song, grid, master } = input;
  const level = loudness(master);
  const peak = toDb(truePeak(master));
  const ceiling = song.master.ceilingDb ?? -1;
  const items: Item[] = [];
  const add = (name: string, ok: boolean, value: string): void => {
    items.push({ name, ok, value });
  };

  let clipped = 0;
  let offset = 0;
  for (const channel of [master.left, master.right]) {
    for (let index = 0; index < channel.length; index += 1) {
      if (Math.abs(channel[index]!) >= 0.9999) clipped += 1;
      offset += channel[index]!;
    }
  }
  offset /= master.left.length * 2;
  add("音割れ", clipped === 0, String(clipped) + " サンプル");
  add("トゥルーピーク", peak <= ceiling + 0.05, peak.toFixed(2) + " dBTP（上限 " + ceiling.toFixed(1) + "）");
  add("直流の偏り", Math.abs(offset) < 0.003, toDb(offset).toFixed(0) + " dB");
  add(
    "統合ラウドネス",
    Math.abs(level.integrated - song.master.lufs) <= 0.7,
    level.integrated.toFixed(2) + " LUFS（目標 " + song.master.lufs.toFixed(1) + "）",
  );
  if (input.mp3 !== undefined) {
    const { gapLu, truePeakDb, deepestDb } = input.mp3;
    add(
      "MP3 の音量",
      faithful(input.mp3),
      "WAV との差 " + gapLu.toFixed(2) + " LU、トゥルーピーク " + truePeakDb.toFixed(2) + " dBTP（跳ねた所だけ最大 " + (-deepestDb).toFixed(1) + " dB 下げた）",
    );
  }

  const timing = Object.entries(song.parts)
    .filter(([, part]) => part.kind === "drum" && (part.events?.length ?? 0) > 0)
    .map(([name, part]) => timingOf(name, part, grid, input.part(name)));
  for (const row of timing) {
    add(
      "打点 " + row.part,
      row.found >= row.hits * 0.95 && Math.abs(row.medianMs) <= 8 && row.jitterMs <= 2,
      String(row.found) + "/" + String(row.hits) + " 打、中央値 " + row.medianMs.toFixed(1) + " ms、ばらつき " + row.jitterMs.toFixed(1) + " ms",
    );
  }

  const offGrid = Object.entries(song.parts)
    .map(([name, part]) => ({
      part: name,
      count: (part.events ?? []).filter((event) => event.free !== true && !onGrid(event.step)).length,
    }))
    .filter((row) => row.count > 0);
  add(
    "拍の格子から外れた音",
    offGrid.length === 0,
    offGrid.length === 0 ? "0 個" : offGrid.map((row) => row.part + " " + String(row.count)).join("、"),
  );

  const clashes = clashesOf(song, grid);
  const refused = clashes.filter((clash) => !clash.allowed);
  add("半音のぶつかり", refused.length === 0, String(refused.length) + " 組（許可済み " + String(clashes.length - refused.length) + "）");

  const rows = song.sections.map((section) => {
    const from = grid.sample(section.bar * STEPS_PER_BAR);
    const to = Math.min(master.left.length, grid.sample((section.bar + section.bars) * STEPS_PER_BAR));
    const cut = { left: master.left.subarray(from, to), right: master.right.subarray(from, to) };
    return {
      name: section.name,
      sec: Number(grid.sec(section.bar * STEPS_PER_BAR).toFixed(2)),
      lufs: Number(loudness(cut).integrated.toFixed(1)),
      bands: bandLevels(cut),
      from,
      to,
    };
  });
  const loudest = rows.toSorted((first, second) => second.lufs - first.lufs)[0];
  if (loudest !== undefined) {
    const wrong = Object.entries(DROP_RANGE).filter(([band, [low, high]]) => {
      const value = loudest.bands[band] ?? -99;
      return value < low || value > high;
    });
    add(
      "帯域の釣り合い（" + loudest.name + "）",
      wrong.length === 0,
      Object.entries(loudest.bands)
        .map(([band, value]) => band + " " + value.toFixed(1))
        .join("、"),
    );
    const side = sideBelow(master, 100, loudest.from, loudest.to);
    add("100 Hz 以下の広がり", side < -15, side.toFixed(1) + " dB");
    const related = correlation(master, loudest.from, loudest.to);
    add("左右の相関", related > 0.15, related.toFixed(2));
  }

  const onsets = Object.values(song.parts).flatMap((part) => (part.events ?? []).map((event) => grid.sec(event.step)));
  const ticks = ticksOf(master, onsets);
  add(
    "発音時刻から離れた鋭い段差",
    true,
    ticks.length === 0
      ? "0 か所"
      : String(ticks.length) +
          " か所。継ぎ目の「プツッ」でないか確かめる: " +
          ticks
            .slice(0, 12)
            .map((tick) => tick.sec.toFixed(3) + " 秒（" + tick.db.toFixed(0) + " dB）")
            .join("、"),
  );

  if (song.track > 0) items.push(...checkHand(song, grid, master, input.part));

  const stemTrimDb = Number((input.stemTrimDb ?? 0).toFixed(2));
  const gaps = silentGaps(master, grid.sample(grid.bars * STEPS_PER_BAR));
  const pass = items.every((item) => item.ok);
  const lines = [
    "",
    String(song.track).padStart(2, "0") + " " + song.title + "  " + (pass ? "合格" : "不合格"),
    ...items.map((item) => (item.ok ? "  ✓ " : "  ✗ ") + item.name + ": " + item.value),
    "  区間ごとの音量: " + rows.map((row) => row.name + " " + row.lufs.toFixed(1)).join("、"),
    ...(gaps.length > 0 ? ["  1秒以上の無音: " + gaps.join("、")] : []),
    ...refused.slice(0, 12).map((clash) => "    " + clash.sec.toFixed(2) + " 秒 " + clash.first + " × " + clash.second),
    "  マスターへの押し込み " + input.masterGainDb.toFixed(1) + " dB、パート別の音声の調整 " + stemTrimDb.toFixed(2) + " dB（全部同じ量）",
  ];
  return {
    track: song.track,
    title: song.title,
    pass,
    items,
    loudness: {
      integrated: Number(level.integrated.toFixed(2)),
      shortTermMax: Number(level.shortTermMax.toFixed(2)),
      momentaryMax: Number(level.momentaryMax.toFixed(2)),
      truePeakDb: Number(peak.toFixed(2)),
      masterGainDb: Number(input.masterGainDb.toFixed(2)),
    },
    stemTrimDb,
    sections: rows.map(({ name, sec, lufs, bands }) => ({ name, sec, lufs, bands })),
    timing,
    clashes: clashes.slice(0, 400),
    offGrid,
    lines,
  };
};
