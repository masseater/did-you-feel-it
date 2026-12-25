import { readdirSync } from "node:fs";
import { db, mixInto, readRaw, stereo, writeWav, type Song } from "../../../../common/src/index.ts";
import { master } from "../../../../common/src/master.ts";

const [cache, ...variants] = process.argv.slice(2);
const dir = new URL("../../.cache/" + cache + "/", import.meta.url).pathname;
const song = ((await import("../song.ts")) as { default: Song }).default;
const tracks = readdirSync(dir)
  .filter((name) => (name.startsWith("stem.") && name.slice(5, -4) in song.stems) || (name.startsWith("return.") && name.slice(7, -4) in (song.returns ?? {})))
  .map((name) => ({ name: name.split(".")[1]!, audio: readRaw(dir + name) }));
for (const variant of variants) {
  const [label, list = ""] = variant.split(":") as [string, string?];
  const gains = new Map(list.split(",").filter(Boolean).map((item) => item.split("=") as [string, string]).map(([name, value]) => [name, Number(value)]));
  const mix = stereo(tracks[0]!.audio.left.length);
  for (const { name, audio } of tracks) {
    const change = gains.get(name) ?? gains.get("*") ?? 0;
    if (change <= -90) continue;
    mixInto(mix, audio, 0, { gain: db(change) });
  }
  writeWav(dir + label + ".wav", master(mix, song.master).audio, 16);
}
