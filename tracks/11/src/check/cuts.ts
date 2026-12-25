import { mkdirSync, existsSync } from "node:fs";
import { readAudio, writeWav, slice, fade, sum, gained, stereo, mixInto, createGrid, barsOf, type Stereo } from "../../../../common/src/index.ts";
import { readRaw } from "../../../../common/src/wav.ts";
const { grid } = await import("../form.ts");
const [out, source, ...spans] = process.argv.slice(2);
mkdirSync(out!, { recursive: true });
const cache = new URL("../../.cache/", import.meta.url).pathname;
const open = (name: string): Stereo => (name.endsWith(".wav") ? readAudio(name) : readRaw(cache + name + ".f32"));
const names = source!.split("+");
const parts = names.map(open);
for (const span of spans) {
  const [name, from, to] = span.split(":");
  const a = Math.max(0, grid.sample(Number(from) * 16) - 9600);
  const b = grid.sample(Number(to) * 16) + 7200;
  const cut = sum(...parts.map((p) => slice(p, a, b)));
  writeWav(out + "/" + name + ".wav", fade(cut, 0.02, 0.05));
}
