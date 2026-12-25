import { hz, midi } from "../../../../common/src/index.ts";
import { TONICS } from "../music.ts";

const PARTIALS = [1, 0.32, 0.12, 0.06];

type Tone = { midi: number; level: number };

const pairRough = (first: number, second: number, one: number, two: number): number => {
  const gap = Math.abs(first - second);
  const width = 0.24 / (0.0207 * Math.min(first, second) + 18.96);
  return Math.min(one, two) * (5 * Math.exp(-3.51 * width * gap) - 5 * Math.exp(-5.75 * width * gap));
};

const rough = (tones: readonly Tone[]): number => {
  const all = tones.flatMap(({ midi: key, level }) => PARTIALS.map((share, index) => ({ f: hz(key) * (index + 1), a: share * level })));
  return all.reduce((total, tone, index) => total + all.slice(index + 1).reduce((sum, other) => sum + pairRough(tone.f, other.f, tone.a, other.a), 0), 0);
};

const names = process.argv.length > 2 ? process.argv.slice(2) : TONICS.map(({ name }) => name);
const placed = names.map((name) => midi(name));
const keys = [...placed, midi("E2"), midi("E3")];
const gaps = keys.flatMap((first, index) => keys.slice(index + 1).map((second) => Math.abs(first - second)));
console.log(names.join(" "));
console.log("粗さ", rough([...["E2", "E3"].map((name) => ({ midi: midi(name), level: 1 })), ...placed.map((key) => ({ midi: key, level: 0.55 }))]).toFixed(1));
console.log("1、11、13半音離れた組", [1, 11, 13].map((wanted) => gaps.filter((gap) => gap === wanted).length).join("、"));
