import { Film } from "../src/film.ts";

const load = async (path: string) => (await fetch(path)).arrayBuffer();
const canvas = document.getElementById("c") as HTMLCanvasElement;
const [data, clips] = await Promise.all([load("/trailer/data/trailer.bin"), load("/mv/stage/clips.bin")]);
const film = new Film(canvas, data, clips);
const small = document.createElement("canvas");
const pen = small.getContext("2d")!;
const shared = window as unknown as { frame: (sec: number, w: number, h: number, kind: string, quality: number, shrink: number) => string; paint: (sec: number, w: number, h: number) => void; film: Film; done: boolean };
shared.film = film;
shared.frame = (sec, w, h, kind, quality, shrink) => {
  film.draw(sec, w, h);
  small.width = Math.round(w / shrink);
  small.height = Math.round(h / shrink);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL(kind, quality);
};
shared.paint = (sec, w, h) => film.draw(sec, w, h);
shared.done = true;
