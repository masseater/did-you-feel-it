import { readMoves } from "../../mv/stage/src/pose.ts";
import { Score } from "../../trailer/src/score.ts";
import { Bench } from "../../trailer/src/scroll.ts";
import { project } from "../../mv/stage/src/view.ts";
import { layoutOf, REACH, type Layout } from "../../trailer/src/shots.ts";
import { fillsOf } from "../src/marks.ts";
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
const READ = 6;

const readable = (w: number, h: number) => {
  const layout = layoutOf(w, h);
  return sheet.spans.map(({ from, y, high, words, line }, index) => {
    const [written, to] = [words.at(-1)!.done, words.at(-1)!.end];
    const whole = Array.from({ length: Math.round(READ * 60) }, (_, frame) => {
      const now = written + frame / 60;
      if (now > last) return false;
      const shot = sheet.camera.shot(now, layout);
      const view = { ...shot, reach: shot.drum * REACH };
      const lap = (line - sheet.path.spot(now).line) * sheet.path.round;
      return Array.from({ length: 13 }, (_, step) => from + 90 + ((to - from - 90) * step) / 12 + lap).every((x) => {
        if (Math.abs((x - shot.at[0]) / shot.drum + shot.turn) > Math.acos(1 / REACH)) return false;
        return [y - high * 0.3, y + high].every((rise) => {
          const [sx, sy] = project(view, x, rise);
          return sx >= 0 && sx <= w && sy >= 0 && sy <= h;
        });
      });
    });
    const gone = whole.indexOf(false);
    return { text: sheet.tune.said[index]!.words.map(([word]) => word).join(" "), written, first: (gone < 0 ? whole.length : gone) / 60, all: whole.filter(Boolean).length / 60 };
  });
};

const peopled = () => {
  const { tune, path, camera, scroll } = sheet;
  const strikes = scroll.leaf.crowd.cast.strikes;
  return {
    empty: tune.phrases.filter(({ beat, from, to }) => beat && !strikes.some((sec) => sec > from - 0.02 && sec < to - 0.02)).map(({ from, to }) => [from, to]),
    fills: fillsOf(tune).map(({ from, struck }) => {
      const now = struck.at(-1)!.sec + 0.05;
      const seen = ([[1920, 1080], [1080, 1920]] as const).map(([w, h]) => {
        const { tip, zoom } = camera.shot(now, layoutOf(w, h));
        return struck.filter(({ sec }) => tip[0] > (path.far(now) - path.far(sec)) * zoom).length;
      });
      return [from, ...seen];
    }),
  };
};

Object.assign(window, {
  sheet,
  spent,
  film: { camera: { cutTimes: sheet.camera.cuts.slice(1).map(({ sec }) => sec), shot: (now: number, layout: Layout) => sheet.camera.shot(now, layout) }, closing: { dark: last } },
  frame: (sec: number, w: number, h: number, kind: string, quality: number, shrink: number) => {
    sheet.drawAt(sec, w, h);
    small.width = Math.round(w / shrink);
    small.height = Math.round(h / shrink);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(canvas, 0, 0, small.width, small.height);
    return small.toDataURL(kind, quality);
  },
  readable,
  peopled,
  paint: (sec: number, w: number, h: number) => sheet.drawAt(sec, w, h),
  done: true,
});
