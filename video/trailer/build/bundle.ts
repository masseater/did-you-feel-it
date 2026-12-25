import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { filled, held, inline, MODULE } from "./page.ts";
import { CLIPS, coded, flags, HOME, pack, SCORE } from "./rig.ts";
import { find, SHARED } from "./score.ts";
import { tapeOf } from "./tape.ts";

const { text } = flags(process.argv.slice(2));
const music = resolve(text("sound", "") || find(SHARED + "/video/trailer/trailer.wav"));
const out = resolve(text("out", HOME + "dist/page"));
const known = existsSync(HOME + "dist/links.json") ? (JSON.parse(readFileSync(HOME + "dist/links.json", "utf8")) as Record<string, string>) : {};

const tape = await tapeOf(music, HOME + "dist/song.mp3");
const code = await pack("src/player/main.ts", { small: true });
const links = Object.fromEntries((["album", "video"] as const).map((name) => ['href="#' + name + '"', text(name, known[name] ?? "") ? 'href="' + text(name, known[name] ?? "") + '"' : ""]));
const html = filled(readFileSync(HOME + "index.html", "utf8"), {
  ' data-song="dist/song.mp3"': ' data-song="song.mp3" data-mark="' + tape.mark + '"',
  [MODULE]: [held("trailer.bin", coded(SCORE)), held("clips.bin", coded(CLIPS)), inline(code)].join("\n"),
  ...links,
});
mkdirSync(out, { recursive: true });
writeFileSync(out + "/index.html", html);
copyFileSync(HOME + "dist/song.mp3", out + "/song.mp3");
console.log("page  " + out + "/index.html " + (Buffer.byteLength(html) / 1e6).toFixed(2) + " MB, " + (code.length / 1e3).toFixed(0) + " kB of it is code; song.mp3 " + (statSync(out + "/song.mp3").size / 1e6).toFixed(2) + " MB");
console.log("sound " + Object.entries(tape.late).map(([name, late]) => name + " " + late.toFixed(2)).join(", ") + " ms late, peak " + tape.peak.toFixed(2) + " dBFS; links " + JSON.stringify(links));
