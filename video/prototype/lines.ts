import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const here = new URL("./", import.meta.url).pathname;
const WAITS = [16, 14, 12, 10, 9, 8, 7, 6, 4, 3, 2, 0];
const BPMS = [175.38, 174, 174.6, 174, 172, 167, 174, 176, 169.41, 173, 170, 172];
const CLIPS = ["bus", "walk", "uneven", "lie", "umbrella", "sweep", "phone", "charleston", "baby", "suitcase", "window", "headphones"];
const BEFORE = 6.2;
const AFTER = 4.4;
const RATE = 400;
const DRUMS = /kick|snare|clap|fill|knock|break|quake|loosen|impact|tom|drum|feet|skakit/i;

type Event = { sec: number; bar: number; step: number; vel?: number; tag?: string };
type Events = { bpm: number; sections: Array<{ name: string; bar: number; sec: number }>; parts: Record<string, { events?: Event[] }> };

const made = (bpm: number): number[] => {
  const step = 60 / bpm / 4;
  const out: number[] = [];
  let sec = -BEFORE;
  let gap = step * 7;
  while (sec < 0) {
    out.push(sec);
    sec += gap;
    gap = Math.max(step, gap * 0.9);
  }
  for (let bar = 0; bar < 4; bar++) for (const place of [0, 4, 7, 10, 12, 14]) out.push((bar * 16 + place) * step);
  return out.filter((value) => value === 0 || value >= step * 4 || value < 0);
};

const lines = WAITS.map((wait, index) => {
  const name = String(index + 1).padStart(2, "0");
  const folder = here + "../../tracks/" + name + "/out/";
  const bpm = BPMS[index]!;
  const step = 60 / bpm / 4;
  let hits = made(bpm);
  let wave: number[] = [];
  if (existsSync(folder + "events.json") && existsSync(folder + "draft.mp3")) {
    const events = JSON.parse(readFileSync(folder + "events.json", "utf8")) as Events;
    const knock = events.parts["knock"]?.events?.[0];
    const section = events.sections.find((item) => /drop|落ち|slip|chorus/i.test(item.name));
    const bar = 240 / events.bpm;
    const drop = knock === undefined ? (section?.sec ?? 60) : wait === 0 ? knock.sec : (knock.bar + 1) * bar;
    hits = Object.entries(events.parts)
      .filter(([part]) => DRUMS.test(part))
      .flatMap(([, part]) => part.events ?? [])
      .filter((event) => (event.vel ?? 1) > 0.55)
      .map((event) => event.sec - drop);
    const early = Object.entries(events.parts)
      .filter(([part]) => !/ambience|air|noise|pad|record/i.test(part))
      .flatMap(([, part]) => part.events ?? [])
      .map((event) => event.sec - drop)
      .filter((sec) => sec < 0);
    hits = [...(hits.filter((sec) => sec > -BEFORE && sec < 0).length < 6 ? early : []), ...hits]
      .filter((sec) => sec > -BEFORE && sec < AFTER)
      .toSorted((first, second) => first - second)
      .reduce<number[]>((kept, sec) => (kept.length === 0 || sec - kept.at(-1)! > 0.05 ? [...kept, sec] : kept), []);
    const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", String(drop - BEFORE), "-t", String(BEFORE + AFTER), "-i", folder + "draft.mp3", "-af", "lowpass=f=90,lowpass=f=90", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"]);
    wave = Array.from(new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4)), (value) => Number(value.toFixed(3)));
  }
  const quiet = -wait * step;
  hits = hits.filter((sec) => sec < quiet - step || sec >= -0.01);
  if (wait > 0) hits.push(quiet);
  if (!hits.some((sec) => Math.abs(sec) < 0.02)) hits.push(0);
  hits.sort((first, second) => first - second);
  return { name, clip: CLIPS[index], wait: wait * step, step, hits: hits.map((sec) => Number(sec.toFixed(3))), wave };
});
writeFileSync(here + "lines.js", "const LINES=" + JSON.stringify({ before: BEFORE, after: AFTER, rate: RATE, lines }) + ";");
console.log(lines.map((line) => line.name + ":" + line.hits.length + (line.wave.length > 0 ? "" : "*")).join(" "));
