import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { midi, SR, toMono } from "../../../../common/src/index.ts";
import { readAudio } from "../../../../common/src/wav.ts";
import { buildBank, type Group, type Slice } from "./build-bank.ts";
import { downsample, median, midiOf, yin } from "./pitch.ts";

const [, , raw, assets, only] = process.argv;
if (raw === undefined || assets === undefined) throw new Error("素材のフォルダと assets のフォルダを渡してください");
const gh = (path: string): string => join(raw, "gh", path);
const list = (path: string): string[] => readdirSync(path).filter((name) => /\.(wav|flac)$/iu.test(name)).toSorted();

type Tuned = Slice & { midi?: number; cents?: number; rmsDb: number };

const tune = (name: string, nominal: (key: string) => number | undefined, window: readonly [number, number]): void => {
  const audio = toMono(readAudio(join(assets, name + ".flac")));
  const path = join(assets, name + ".json");
  const slices = JSON.parse(readFileSync(path, "utf8")) as Slice[];
  const tuned = slices.map((slice): Tuned => {
    const part = audio.subarray(slice.at, slice.at + slice.length);
    const from = Math.min(part.length - 1, Math.round(window[0] * SR));
    const to = Math.min(part.length, Math.round(window[1] * SR));
    let power = 0;
    for (let index = from; index < to; index += 1) power += part[index]! ** 2;
    const rmsDb = Number((10 * Math.log10(power / Math.max(1, to - from) + 1e-12)).toFixed(2));
    const target = nominal(slice.key);
    if (target === undefined) return { ...slice, rmsDb };
    const wanted = 440 * 2 ** ((target - 69) / 12);
    const by = Math.max(1, Math.floor(SR / Math.max(3000, wanted * 24)));
    const slow = downsample(Float32Array.from(part.subarray(from, to)), by);
    const rate = SR / by;
    const size = Math.min(slow.length - 1, Math.round((4.5 / wanted) * rate) + Math.round(0.02 * rate));
    const cents: number[] = [];
    for (let at = 0; at + size < slow.length; at += Math.round(0.03 * rate)) {
      const { hz, clarity } = yin(slow, rate, at, size, wanted * 0.82, wanted * 1.22);
      if (clarity > 0.7) cents.push((midiOf(hz) - target) * 100);
    }
    const off = cents.length > 0 ? median(cents) : 0;
    if (Math.abs(off) > 60) console.log("音程が離れています", slice.key, off.toFixed(0));
    return { ...slice, midi: target, cents: Number(off.toFixed(1)), rmsDb };
  });
  writeFileSync(path, JSON.stringify(tuned));
  console.log(name, "ずれの中央値", median(tuned.map((slice) => Math.abs(slice.cents ?? 0))).toFixed(1), "セント");
};

const noteOf = (key: string): number => midi(key.split("/")[1]!);
const named = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const pizz = async (): Promise<void> => {
  const folder = gh("dsmolken.double-bass/pizz");
  const groups: Group[] = list(folder).flatMap((name) => {
    const found = /^pizz_([a-g]b?\d)_([pmf])([a-d])\.wav$/u.exec(name);
    if (found === null || found[1] === "c1") return [];
    const file = join(folder, name);
    return [{ ref: file, entries: [{ key: ["pizz", named(found[1]!), found[2], found[3]].join("/"), file, sec: 2.6 }] }];
  });
  await buildBank("pizz", assets, groups);
  tune("pizz", noteOf, [0.06, 0.7]);
};

const arco = async (): Promise<void> => {
  const folder = gh("dsmolken.double-bass/arco");
  const groups: Group[] = list(folder).flatMap((name) => {
    const found = /^arco_([a-g]b?\d)_(pp|p|mf|f|ff)_(down|up)\.wav$/u.exec(name);
    if (found === null || found[2] === "pp" || found[1] === "c1") return [];
    const file = join(folder, name);
    return [{ ref: file, entries: [{ key: ["arco", named(found[1]!), found[2], found[3]].join("/"), file, sec: 5 }] }];
  });
  await buildBank("arco", assets, groups, { thresholdDb: -30 });
  tune("arco", noteOf, [0.4, 1.6]);
};

const thumps = async (): Promise<void> => {
  const noises = gh("dsmolken.double-bass/pizz/noises");
  const rubs = gh("dsmolken.double-bass/arco/noises");
  const groups: Group[] = [
    ...list(noises)
      .filter((name) => /(slap|click|thump|mute)/u.test(name))
      .map((name): Group => ({ ref: join(noises, name), entries: [{ key: "noise/" + name.replace(/^pizz_noise_|\.wav$/gu, ""), file: join(noises, name), sec: 0.6 }] })),
    ...list(rubs)
      .filter((name) => /(zipperlike|high_short|jumpy_short)/u.test(name))
      .map((name): Group => ({ ref: join(rubs, name), entries: [{ key: "rub/" + name.replace(/^arco_noise_|\.wav$/gu, ""), file: join(rubs, name), sec: 0.5 }] })),
  ];
  await buildBank("thumps", assets, groups);
  tune("thumps", () => undefined, [0, 0.2]);
};

const zither = async (): Promise<void> => {
  const folder = gh("VCSL/Chordophones/Zithers/Dan Tranh/Normal");
  const groups: Group[] = list(folder).flatMap((name) => {
    const found = /^([A-Ga-g]#?\d)_(mf|f|ff)_(\d)\.wav$/u.exec(name);
    if (found === null) return [];
    const file = join(folder, name);
    return [{ ref: file, entries: [{ key: ["normal", named(found[1]!), found[2], found[3]].join("/"), file, sec: 2.6 }] }];
  });
  await buildBank("zither", assets, groups);
  tune("zither", (key) => noteOf(key) + 12, [0.15, 1]);
};

const jobs = { pizz, arco, thumps, zither };
for (const [name, job] of Object.entries(jobs)) if (only === undefined || only === name) await job();
