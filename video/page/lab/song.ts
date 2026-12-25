import { readMoves } from "../../mv/stage/src/pose.ts";
import { Score } from "../../trailer/src/score.ts";
import { Bench } from "../../trailer/src/scroll.ts";
import { SongSheet } from "../src/song.ts";

const track = Number(new URLSearchParams(location.search).get("song") ?? 1);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const { slug } = await fetch("/page/dist/songs/" + String(track).padStart(2, "0") + ".card.json").then((answer) => answer.json() as Promise<{ slug: string }>);
const [{ data }, clips] = await Promise.all([fetch("/page/dist/songs/" + slug + ".data.json").then((answer) => answer.json() as Promise<{ data: string }>), fetch("/mv/stage/clips.bin").then((answer) => answer.arrayBuffer())]);
const score = new Score(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)).buffer);
const spent: number[] = [];
let mark = performance.now();
const making = SongSheet.build(new Bench(canvas), score, readMoves(clips), track - 1);
let made = making.next();
while (!made.done) {
  spent.push(performance.now() - mark);
  mark = performance.now();
  made = making.next();
}
const sheet = made.value;
const small = document.createElement("canvas");
const pen = small.getContext("2d")!;
const last = score.seconds - 0.05;
Object.assign(window, {
  sheet,
  spent,
  film: { camera: { cutTimes: sheet.camera.cuts.slice(1).map(({ sec }) => sec) }, closing: { dark: last } },
  frame: (sec: number, w: number, h: number, kind: string, quality: number, shrink: number) => {
    sheet.drawAt(sec, w, h);
    small.width = Math.round(w / shrink);
    small.height = Math.round(h / shrink);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(canvas, 0, 0, small.width, small.height);
    return small.toDataURL(kind, quality);
  },
  done: true,
});
