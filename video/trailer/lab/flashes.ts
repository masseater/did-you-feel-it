export const MOST = 3;
export const BUSY = 0.55;
const AREA = 0.25;

export type Flash = { together: number; busy: number };

export const lightOf = Float64Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));

export const flashesOf = (grids: Uint8Array[], fps: number, wide: number, high: number) => {
  const count = wide * high;
  const [top, low, way] = [new Uint8Array(grids[0]!), new Uint8Array(grids[0]!), new Int8Array(count)];
  const lately = [1, -1].map(() => new Int32Array(count).fill(-99));
  const turns = Array.from({ length: fps }, () => new Uint8Array(count));
  const second = new Uint8Array(count);
  const [w, h] = [Math.round(wide * (wide > high ? 1 / 3 : 3 / 4)), Math.round(high / 3)];
  const fields: Array<{ x: number; y: number; w: number; h: number }> = [{ x: 0, y: 0, w: wide, h: high }];
  for (let y = 0; y + h <= high; y += 3) for (let x = 0; x + w <= wide; x += 3) fields.push({ x, y, w, h });
  const states = fields.map(() => ({ last: 0, marks: [] as number[] }));
  const sums = new Int32Array((wide + 1) * (high + 1));
  const near = Math.round(fps / 10);
  const shares = (test: (cell: number) => number) => {
    for (let y = 0, cell = 0; y < high; y++) for (let x = 0; x < wide; x++, cell++) sums[(y + 1) * (wide + 1) + x + 1] = test(cell) + sums[y * (wide + 1) + x + 1]! + sums[(y + 1) * (wide + 1) + x]! - sums[y * (wide + 1) + x]!;
    return fields.map((one) => (sums[(one.y + one.h) * (wide + 1) + one.x + one.w]! - sums[one.y * (wide + 1) + one.x + one.w]! - sums[(one.y + one.h) * (wide + 1) + one.x]! + sums[one.y * (wide + 1) + one.x]!) / one.w / one.h);
  };
  return grids.map((grid, frame) => {
    const slot = turns[frame % fps]!;
    for (let cell = 0; cell < count; cell++) {
      second[cell]! -= slot[cell]!;
      slot[cell] = 0;
      const value = grid[cell]!;
      if (value > top[cell]!) top[cell] = value;
      if (value < low[cell]!) low[cell] = value;
      const fell = way[cell]! >= 0 && top[cell]! - value >= 25.5 && value < 204;
      const rose = way[cell]! <= 0 && value - low[cell]! >= 25.5 && low[cell]! < 204;
      if (!fell && !rose) continue;
      way[cell] = rose ? 1 : -1;
      top[cell] = low[cell] = value;
      lately[rose ? 0 : 1]![cell] = frame;
      slot[cell] = 1;
      second[cell]!++;
    }
    const up = shares((cell) => Number(frame - lately[0]![cell]! < near));
    const down = shares((cell) => Number(frame - lately[1]![cell]! < near));
    const together = states.map((state, index) => {
      const turn = up[index]! >= AREA && up[index]! > down[index]! * 2 ? 1 : down[index]! >= AREA && down[index]! > up[index]! * 2 ? -1 : 0;
      if (turn && turn !== state.last) {
        state.last = turn;
        state.marks.push(frame);
      }
      while (state.marks[0]! <= frame - fps) state.marks.shift();
      return Math.floor(state.marks.length / 2);
    });
    return { together: Math.max(...together), busy: second.reduce((sum, turns) => sum + Number(turns > MOST * 2), 0) / count };
  });
};

const spansOf = (list: number[], fps: number, gap = 0.4) => {
  const spans: Array<{ from: number; to: number; most: number }> = [];
  list.forEach((value, index) => {
    if (!value) return;
    const span = spans.at(-1);
    if (span && index / fps - span.to < gap) Object.assign(span, { to: index / fps, most: Math.max(span.most, value) });
    else spans.push({ from: index / fps, to: index / fps, most: value });
  });
  return spans.map(({ from, to, most }) => from.toFixed(1) + "-" + to.toFixed(1) + " (" + most + ")").join(", ") || "never";
};

export const tellOf = (found: Flash[], fps: number) => [
  "a quarter of the field flashes as one at most " + Math.max(...found.map((one) => one.together)) + " times a second; more than " + MOST + ": " + spansOf(found.map((one) => (one.together > MOST ? one.together : 0)), fps),
  "strokes pass one spot more than " + MOST + " times a second in at most " + Math.round(Math.max(...found.map((one) => one.busy)) * 100) + "% of the picture; over " + BUSY * 100 + "%: " + spansOf(found.map((one) => (one.busy > BUSY ? Math.round(one.busy * 100) : 0)), fps),
];
