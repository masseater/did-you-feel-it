import { readFileSync } from "node:fs";
import { waitOf } from "../../../common/src/hand.ts";
import { ORDER } from "../../../make/order.ts";
import { idOf, REPO, type Song } from "../../trailer/build/score.ts";
import type { Card } from "../src/card.ts";

const LEAST = 4;
const LINE = 16;
const LEAD = 2;
const PULSE = 19;

export const barOf = (song: Song) => 240 / song.bpm;

export const gapOf = (track: number, next: Song) => (ORDER[track - 1]!.joined ? 0 : (waitOf(ORDER[track % ORDER.length]!.track) * 30) / next.bpm);

export const slugOf = (title: string) =>
  title
    .toLowerCase()
    .replaceAll("′", "-prime")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const HEADING = "### 最初に聴く場所";

export const listedBar = (song: Song, track: number) => {
  const text = readFileSync(REPO + "/album.md", "utf8");
  const cells = text
    .slice(text.indexOf(HEADING))
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .find((row) => row[1] === idOf(track));
  if (!cells) throw new Error("no listed moment for " + track);
  const [min, sec] = cells[2]!.split(":").map(Number);
  return Math.round((min! * 60 + sec!) / barOf(song));
};

export const waitsOf = (song: Song) => {
  const hits = ["kick", "snare", "impact"].flatMap((part) => song.parts[part]?.events ?? []).map((event) => event.sec);
  return (song.parts["knock"]?.events ?? []).map(({ sec }): [number, number] => {
    const next = Math.min(...hits.filter((hit) => hit > sec - 0.02 && hit < sec + (18 * 15) / song.bpm));
    return [sec, Number.isFinite(next) ? next : sec];
  });
};

export const dropsOf = (song: Song) => {
  const bar = barOf(song);
  const starts = song.sections.map((section) => section.bar * bar);
  return waitsOf(song).filter(([, sec]) => starts.some((start) => Math.abs(start - sec) < 0.03));
};

export const turnOf = (song: Song) => (Number(song.track) === 1 ? PULSE : song.sections.every(({ bars }) => bars % 12 === 0) ? 12 : LINE);

export const seamOf = (song: Song, listed: number) => {
  const turn = turnOf(song);
  if (turn === PULSE) return 0;
  const bars = dropsOf(song).map(([, sec]) => Math.round(sec / barOf(song)));
  const first = bars.find((bar) => bar >= listed) ?? listed;
  const into = (bar: number, seam: number) => (((bar - seam) % turn) + turn) % turn;
  const seams = Array.from({ length: turn - LEAST }, (_, index) => index + 1).filter((seam) => bars.every((bar) => into(bar, seam) >= LEAST));
  const worth = (seam: number) => bars.reduce((sum, bar) => sum + into(bar, seam), into(first, seam) * 0.5) - seam * 0.01;
  return seams.sort((a, b) => worth(a) - worth(b))[0] ?? turn - LEAST;
};

export const cardOf = (song: Song, track: number, { seconds, gap }: Pick<Card, "seconds" | "gap">): Omit<Card, "mark"> => {
  const bar = barOf(song);
  const cut = listedBar(song, track) * bar;
  const from = Math.max(0, cut - LEAD * bar);
  const arrive = waitsOf(song).find(([knock]) => knock > from + bar / 4 && knock < cut)?.[0] ?? cut;
  const round = (sec: number) => Number(sec.toFixed(4));
  return { slug: slugOf(song.title), title: song.title, seconds: round(seconds), gap: round(gap), from: round(from), arrive: round(arrive), cut: round(cut), bar: round(bar) };
};
