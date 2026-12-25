import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { median, track } from "./pitch.ts";

const [, , raw, out] = process.argv;
if (raw === undefined || out === undefined) throw new Error("素材のフォルダと書き出し先を渡してください");
const full = join(raw, "vocalset/x/FULL");

export type Sung = { singer: number; vowel: string; kind: string; file: string; from: number; sec: number; midi: number; spread: number; db: number; fresh: boolean };

const found: Sung[] = [];
for (let singer = 1; singer <= 9; singer += 1) {
  for (const kind of ["scales/belt", "arpeggios/belt", "scales/straight", "arpeggios/straight", "long_tones/straight", "long_tones/forte", "scales/slow_forte", "arpeggios/slow_forte"]) {
    const folder = join(full, "female" + singer, kind);
    let names: string[] = [];
    try {
      names = readdirSync(folder);
    } catch {
      continue;
    }
    for (const name of names) {
      const vowel = /_([aeiou])\.wav$/u.exec(name)?.[1];
      if (vowel === undefined || vowel === "u" || vowel === "i") continue;
      const file = join(folder, name);
      const frames = track(file, 170, 1100, { hopMs: 10, sizeMs: 26 });
      const loud = Math.max(...frames.map((frame) => frame.db));
      let start = -1;
      const close = (end: number): void => {
        if (start < 0) return;
        const part = frames.slice(start, end);
        const sec = part.length * 0.01;
        if (sec >= 0.18) {
          const pitch = median(part.map((frame) => frame.midi));
          const before = frames[Math.max(0, start - 4)]!;
          found.push({
            singer,
            vowel,
            kind,
            file: file.slice(full.length + 1),
            from: Number((frames[start]!.sec - 0.013).toFixed(3)),
            sec: Number(sec.toFixed(2)),
            midi: Number(pitch.toFixed(2)),
            spread: Number((median(part.map((frame) => Math.abs(frame.midi - pitch))) * 100).toFixed(0)),
            db: Number(median(part.map((frame) => frame.db)).toFixed(1)),
            fresh: before.db < loud - 28,
          });
        }
        start = -1;
      };
      let anchor = 0;
      frames.forEach((frame, index) => {
        const sung = frame.clarity > 0.85 && frame.db > loud - 26;
        if (!sung) {
          close(index);
          return;
        }
        if (start < 0) {
          start = index;
          anchor = frame.midi;
          return;
        }
        const recent = median(frames.slice(Math.max(start, index - 8), index + 1).map((item) => item.midi));
        if (Math.abs(frame.midi - anchor) > 0.75 && Math.abs(recent - anchor) > 0.6) {
          close(index);
          start = index;
          anchor = frame.midi;
        } else if (index - start < 8) {
          anchor = recent;
        }
      });
      close(frames.length);
    }
  }
}
writeFileSync(out, JSON.stringify(found));
console.log(found.length + " 音");
