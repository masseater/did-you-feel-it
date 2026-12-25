import { Film } from "../../trailer/src/film.ts";
import { layoutOf } from "../../trailer/src/shots.ts";
import { Cover } from "../src/player/cover.ts";

const canvas = document.getElementById("c") as HTMLCanvasElement;
const [score, clips] = await Promise.all(["/trailer/data/trailer.bin", "/mv/stage/clips.bin"].map((path) => fetch(path).then((answer) => answer.arrayBuffer())));
const film = new Film(canvas, score!, clips!);
const cover = new Cover(film);
Object.assign(window, {
  film,
  frame: (line: number, share: number, dive: number, w: number, h: number) => {
    const layout = layoutOf(w, h);
    const size = layout.tall ? w * 0.95 : h * 0.95;
    cover.draw(layout, { box: { x: layout.tall ? w * 0.025 : h * 0.025, y: h * 0.025, size }, at: cover.spot(line, share), lift: 0, flex: [0, 0], dive });
    return canvas.toDataURL("image/jpeg", 0.9);
  },
  done: true,
});
