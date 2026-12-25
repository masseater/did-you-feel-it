import { Film, type SceneName } from "../src/film.ts";

const load = async (path: string) => (await fetch(path)).arrayBuffer();
const start = performance.now();
const [song, clips] = await Promise.all([load("/data/song.bin"), load("/stage/clips.bin")]);
const only = new URLSearchParams(location.search).get("only")?.split(",") as SceneName[] | undefined;
const film = new Film(document.getElementById("c") as HTMLCanvasElement, song, clips, only);
console.info("built", Math.round(performance.now() - start));
const canvas = film.stage.canvas;
const small = document.createElement("canvas");
Object.assign(window, {
  film,
  frame: async (now: number, w: number, h: number, kind = "image/jpeg", quality = 0.92, shrink = 1) => {
    film.draw(now, w, h);
    let source: HTMLCanvasElement = canvas;
    if (shrink !== 1) {
      small.width = Math.round(w * shrink);
      small.height = Math.round(h * shrink);
      const context = small.getContext("2d", { willReadFrequently: true })!;
      context.imageSmoothingQuality = "high";
      context.drawImage(canvas, 0, 0, small.width, small.height);
      source = small;
    }
    return source.toDataURL(kind, quality);
  },
  done: true,
});
