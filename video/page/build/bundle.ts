import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { filled, held, inline, linksOf, MODULE } from "../../trailer/build/page.ts";
import { CLIPS, coded, flags, pack, SCORE } from "../../trailer/build/rig.ts";
import type { Card } from "../src/card.ts";
import { notesOf, rowsOf } from "./notes.ts";

const here = resolve(import.meta.dirname, "..");
const { text } = flags(process.argv.slice(2));
const out = resolve(text("out", here + "/dist/page"));
const songs = here + "/dist/songs";
const known = existsSync(here + "/dist/links.json") ? (JSON.parse(readFileSync(here + "/dist/links.json", "utf8")) as Record<string, string>) : {};
const cards = readdirSync(songs)
  .filter((name) => name.endsWith(".card.json"))
  .sort()
  .map((name) => JSON.parse(readFileSync(songs + "/" + name, "utf8")) as Card);

const picture = here + "/dist/cover/cover.jpg";
if (!existsSync(picture) || statSync(picture).mtimeMs < statSync(SCORE).mtimeMs) execFileSync("node", [here + "/../cover/build/cover.ts", "--size", "1200", "--out", here + "/dist/cover"], { stdio: "inherit" });

const code = await pack(here + "/src/player/main.ts", { small: true });
const links = linksOf({ trailer: text("trailer", known["trailer"] ?? ""), video: text("video", known["video"] ?? "") });
const html = filled(readFileSync(here + "/index.html", "utf8"), {
  "<!-- rows -->": rowsOf(cards),
  "<!-- notes -->": notesOf(cards),
  [MODULE]: ['<script type="application/json" id="cards">' + JSON.stringify(cards).replaceAll("<", "\\u003c") + "</script>", held("trailer.bin", coded(SCORE)), held("clips.bin", coded(CLIPS)), inline(code)].join("\n"),
  ...links,
});
mkdirSync(out + "/songs", { recursive: true });
writeFileSync(out + "/index.html", html);
copyFileSync(picture, out + "/cover.jpg");
let size = 0;
for (const { slug } of cards) {
  for (const name of [slug + ".mp3", slug + ".data.json"]) {
    copyFileSync(songs + "/" + name, out + "/songs/" + name);
    size += statSync(songs + "/" + name).size;
  }
}
console.log(out + "/index.html", (Buffer.byteLength(html) / 1e6).toFixed(2) + " MB,", (code.length / 1e3).toFixed(0) + " kB of it is code; songs", (size / 1e6).toFixed(1) + " MB; links", JSON.stringify(links));
