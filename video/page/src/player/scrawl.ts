import { lay } from "../../../mv/src/player/letter.ts";

const SPACE = "http://www.w3.org/2000/svg";
const UP = 2.2;
const DOWN = 1.05;
const STEP = 2.95;

type Options = { room?: number; seed?: number; bold?: number };

const drawn = (path: string, wide: number, high: number, bold: number) => {
  const svg = document.createElementNS(SPACE, "svg");
  const line = document.createElementNS(SPACE, "path");
  svg.setAttribute("viewBox", [-bold, 0, wide + bold * 2, high].join(" "));
  svg.setAttribute("width", String(wide + bold * 2));
  svg.setAttribute("height", String(high));
  svg.setAttribute("aria-hidden", "true");
  line.setAttribute("d", path);
  line.setAttribute("stroke-width", String(bold));
  svg.append(line);
  return svg;
};

const along = (dots: Array<[number, number]>) => "M" + dots.map((dot) => dot.map((value) => Math.round(value * 10) / 10).join(" ")).join("L");

export const scrawl = (words: string, scale: number, { room = Infinity, seed = 4, bold = 2 }: Options = {}) => {
  const text = lay(words, scale, room, seed);
  const lines: string[] = [];
  for (const { script, x, row } of text.words) {
    const spot = (px: number, py: number): [number, number] => [(x + px) * scale, (row * STEP + UP - py) * scale];
    let run: Array<[number, number]> = [];
    for (const dot of script.path) {
      if (dot.up) {
        if (run.length > 1) lines.push(along(run));
        run = [];
      }
      run.push(spot(dot.x, dot.y));
    }
    if (run.length > 1) lines.push(along(run));
    for (const { points } of script.extras) lines.push(along(points.map(([px, py]) => spot(px, py))));
  }
  return drawn(lines.join(""), text.wide, ((text.rows - 1) * STEP + UP + DOWN) * scale, bold);
};

const wobble = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value) - 0.5;
};

export const goSign = (size: number, bold: number) => {
  const strokes = 7;
  const dots = Array.from({ length: strokes * 2 }, (_, index): [number, number] => {
    const stroke = index >> 1;
    const place = stroke / (strokes - 0.35);
    const down = (stroke % 2 ? -1 : 1) * (index % 2 ? -1 : 1);
    return [place * size * 0.86 + wobble(index) * 0.8 + 2, size / 2 + (down * (1 - place) * size * (1 + wobble(stroke + 3) * 0.07)) / 2];
  });
  return drawn(along(dots), size, size, bold);
};

export const holdSign = (size: number, bold: number) => {
  const lines = [0.24, 0.64].flatMap((side, turn) =>
    [0, 1, 2].map((pass) => {
      const x = (side + (pass - 1) * 0.085) * size;
      return along([
        [x + 0.6, size * (0.04 + Math.abs(wobble(pass + turn * 9)) * 0.06)],
        [x - 0.6, size * (0.96 - Math.abs(wobble(pass + turn * 5)) * 0.06)],
      ]);
    }),
  );
  return drawn(lines.join(""), size, size, bold);
};
