import { execFileSync } from "node:child_process";
import { quoteFile } from "../quotes.ts";
const [out = "/tmp/quotes.png", ...rest] = process.argv.slice(2);
const list = (rest.length > 0 ? rest : ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]).map(Number);
const inputs = list.flatMap((track) => ["-i", quoteFile(track)]);
const chains = list.map((_, index) => "[" + String(index) + ":a]apad=whole_dur=2.8,aresample=16000,showspectrumpic=s=520x340:legend=0:scale=log:fscale=log:start=60:stop=6000:gain=3:drange=70:mode=combined[p" + String(index) + "]");
const columns = Math.min(4, list.length);
const layout = list.map((_, index) => String((index % columns) * 520) + "_" + String(Math.floor(index / columns) * 340)).join("|");
execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", chains.join(";") + ";" + list.map((_, index) => "[p" + String(index) + "]").join("") + (list.length > 1 ? "xstack=inputs=" + String(list.length) + ":layout=" + layout + ":fill=black[o]" : "null[o]"), "-map", "[o]", "-frames:v", "1", out]);
