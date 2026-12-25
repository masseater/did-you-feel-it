import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { flags, HOME, openFilm, pack, readSong, summer } from "./rig.ts";

type Shape = "wide" | "tall";
type Scene = { name: string; from: number; to: number };
type Row = { time: number; spent: number; indices: number; points: number; flat: boolean };
type Strike = { time: number; still: number; seen: number; bends: number[] };
type Order = [number, number, number];
type Probe = {
  scenes: Scene[];
  renderer: string;
  warm: (w: number, h: number) => void;
  prints: (orders: Order[]) => string[];
  walk: (times: number[], w: number, h: number, side: number) => { grid: string; rows: Row[]; failure: string };
  strikes: (times: number[], w: number, h: number) => { rows: Strike[]; failure: string };
  still: (time: number, w: number, h: number) => string;
};

const SMALL: Record<Shape, [number, number]> = { wide: [384, 216], tall: [216, 384] };
const FULL: Record<Shape, [number, number]> = { wide: [1920, 1080], tall: [1080, 1920] };
const SIDE = 4;
const FPS = 30;
const SPAN = 4;
const AREA = 0.25;
const WINDOW = 3;
const LEADS = 2;
const TENTH = 25.5;
const DARK = 204;
const VIEWED = [1024, 768] as const;
const FIELD = [341, 256] as const;
const BRIGHT = { width: { wide: "328", tall: "183" }, least: 170, step: 2 };
const MOST = 3;
const SCREAM = 1 / 12;
const SLOW = 2;
const MARK = 12;
const BEND = 0.8;

const [name = "all", ...rest] = process.argv.slice(2);
const { text, number, on } = flags(rest);
const shapes = text("shape", "wide,tall").split(",") as Shape[];
const workers = number("workers", 1);
const again = on("again");
const store = HOME + "dist/check/";
mkdirSync(store, { recursive: true });

const song = readSong(text("track", ""));
const from = number("from", 0);
const to = Math.min(song.seconds, number("to", song.seconds));

const code = await pack("build/probe.ts");
const heard: string[] = [];
const crew: Array<Awaited<ReturnType<typeof openFilm>>> = [];
const hire = async () => {
  const film = await openFilm(code.code, (line) => heard.push(line));
  crew.push(film);
  return film;
};
const { scenes, renderer } = await (await hire()).page.evaluate(() => {
  const { scenes, renderer } = window as unknown as Probe;
  return { scenes, renderer };
});
const sum = summer(code, "build/probe.ts", scenes.map((scene) => scene.name));

const share = async <Job, Result>(jobs: Job[], work: (page: (typeof crew)[number]["page"], job: Job) => Promise<Result>, told: (done: number, all: number) => void = () => {}) => {
  while (crew.length < Math.min(workers, jobs.length)) await hire();
  const results: Result[] = [];
  const queue = jobs.map((job, index) => ({ job, index }));
  let done = 0;
  await Promise.all(
    crew.map(async ({ page }) => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        results[next.index] = await work(page, next.job);
        told(++done, jobs.length);
      }
    }),
  );
  return results;
};

const spans = Array.from({ length: Math.ceil(to / SPAN) - Math.floor(from / SPAN) }, (_, index) => {
  const start = (Math.floor(from / SPAN) + index) * SPAN;
  const end = Math.min(song.seconds, start + SPAN);
  return { start, end, used: scenes.filter((scene) => scene.from <= end && scene.to >= start).map((scene) => scene.name) };
});

const kept = async <Result extends { failure: string }>(kind: string, shape: Shape, work: (page: (typeof crew)[number]["page"], span: (typeof spans)[number]) => Promise<Result>) => {
  const place = (span: (typeof spans)[number]) => {
    const head = kind + "-" + shape + "-" + String(span.start).padStart(3, "0") + "-";
    return { head, file: store + head + sum(span.used, kind, SMALL[shape], SIDE, FPS, span.start, span.end, renderer) + ".json" };
  };
  const missing = spans.filter((span) => again || !existsSync(place(span).file));
  const began = Date.now();
  await share(
    missing,
    async (page, span) => {
      await page.evaluate(([w, h]) => (window as unknown as Probe).warm(w, h), SMALL[shape]);
      const result = await work(page, span);
      const { head, file } = place(span);
      for (const old of readdirSync(store)) if (old.startsWith(head)) rmSync(store + old);
      if (!result.failure) writeFileSync(file, JSON.stringify(result));
      else heard.push(result.failure + " between " + span.start + " and " + span.end + " s in " + shape);
    },
    (done, all) => (done % 5 === 0 || done === all) && console.log("  " + kind + " " + shape + " " + done + "/" + all + " parts drawn, " + ((Date.now() - began) / 1000).toFixed(0) + " s"),
  );
  return spans.flatMap((span) => (existsSync(place(span).file) ? [JSON.parse(readFileSync(place(span).file, "utf8")) as Result] : []));
};

const walk = (shape: Shape) =>
  kept("walk", shape, (page, { start, end }) => {
    const times = Array.from({ length: Math.round((end - start) * FPS) }, (_, index) => start + (index + 0.5) / FPS).filter((time) => time < end);
    return page.evaluate(([times, w, h, side]) => (window as unknown as Probe).walk(times, w, h, side), [times, ...SMALL[shape], SIDE] as const);
  });

const table = (rows: Array<Array<string | number>>) => {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => String(row[column]).length)));
  for (const row of rows) console.log("  " + row.map((cell, column) => (column === 0 ? String(cell).padEnd(widths[0]!) : String(cell).padStart(widths[column]!))).join("   "));
};
const sceneAt = (time: number) => scenes.findLast((scene) => time >= scene.from - 1e-6)!.name;
const inScene = <Item extends { time: number }>(items: Item[]) => scenes.map((scene) => ({ scene, items: items.filter((item) => sceneAt(item.time) === scene.name) })).filter(({ items }) => items.length > 0);
const clock = (time: number) => time.toFixed(2) + " s";

const order = async () => {
  let failed = 0;
  const rows: Array<Array<string | number>> = [["layout", "frames", "in another order", "after a reload", "with other sizes between"]];
  for (const shape of shapes) {
    const [w, h] = SMALL[shape];
    const times = scenes.flatMap((scene) => [0.02, 0.27, 0.5, 0.73, 0.98].map((at) => scene.from + (scene.to - scene.from) * at)).filter((time) => time >= from && time <= to);
    const seen = async (orders: Order[]) => {
      const film = await openFilm(code.code, (line) => heard.push(line));
      const prints = await film.page.evaluate((orders) => (window as unknown as Probe).prints(orders), orders);
      await film.browser.close();
      return new Map(orders.flatMap(([time, wide], index) => (wide === w ? [[time, prints[index]!] as const] : [])));
    };
    const mixed = times.map((time, index) => ({ time, key: (index * 7919 + 13) % 101 })).toSorted((a, b) => a.key - b.key);
    const first = await seen(times.map((time) => [time, w, h]));
    const shuffled = await seen(mixed.map(({ time }) => [time, w, h]));
    const between = await seen(mixed.flatMap(({ time }, index): Order[] => [[times[(index * 17 + 5) % times.length]!, index % 2 ? h + 40 : w + 96, index % 2 ? w + 20 : h + 54], [time, w, h]]));
    const wrong = (other: Map<number, string>) => times.filter((time) => other.get(time) !== first.get(time));
    const found = [wrong(shuffled), wrong(await seen(times.toReversed().map((time) => [time, w, h]))), wrong(between)];
    failed += found.flat().length;
    rows.push([shape, times.length, ...found.map((list) => (list.length ? list.length + " differ" : "identical"))]);
    for (const time of new Set(found.flat())) heard.push(shape + " differs at " + clock(time) + " in " + sceneAt(time));
  }
  table(rows);
  return failed === 0;
};

const turner = (count: number) => {
  const [top, low, way] = [new Float32Array(count).fill(-1), new Float32Array(count).fill(1e9), new Int8Array(count)];
  return (values: ArrayLike<number>) =>
    Int8Array.from({ length: count }, (_, index) => {
      const value = values[index]!;
      top[index] = Math.max(top[index]!, value);
      low[index] = Math.min(low[index]!, value);
      const turn = way[index]! >= 0 && top[index]! - value >= TENTH && value < DARK ? -1 : way[index]! <= 0 && value - low[index]! >= TENTH && low[index]! < DARK ? 1 : 0;
      if (turn) {
        way[index] = turn;
        top[index] = low[index] = value;
      }
      return turn;
    });
};

const flashesOf = (grids: Uint8Array[], times: number[], wide: number, high: number) => {
  const count = wide * high;
  const [rises, falls] = [new Int32Array(count).fill(-99), new Int32Array(count).fill(-99)];
  const all = { x: 0, y: 0, wide, high };
  const fields = [all, all];
  const fit = Math.min(VIEWED[0] / wide, VIEWED[1] / high);
  const [w, h] = [Math.min(wide, Math.round(FIELD[0] / fit)), Math.min(high, Math.round(FIELD[1] / fit))];
  for (let y = 0; y + h <= high; y += 3) for (let x = 0; x + w <= wide; x += 3) fields.push({ x, y, wide: w, high: h });
  const states = fields.map(() => ({ last: 0, marks: [] as number[], lights: [] as number[] }));
  const area = new Int32Array((wide + 1) * (high + 1));
  const at = (x: number, y: number) => area[y * (wide + 1) + x]!;
  const means = (value: (cell: number) => number) => {
    for (let y = 0, cell = 0; y < high; y++) for (let x = 0; x < wide; x++, cell++) area[(y + 1) * (wide + 1) + x + 1] = value(cell) + at(x + 1, y) + at(x, y + 1) - at(x, y);
    return fields.map((one) => (at(one.x + one.wide, one.y + one.high) - at(one.x + one.wide, one.y) - at(one.x, one.y + one.high) + at(one.x, one.y)) / one.wide / one.high);
  };
  const [cells, lights] = [turner(count), turner(fields.length)];
  const lately = (marks: number[], frame: number) => {
    while (marks[0]! <= frame - FPS) marks.shift();
    return marks.length / 2;
  };
  return grids.map((grid, frame) => {
    cells(grid).forEach((turn, cell) => turn && ((turn > 0 ? rises : falls)[cell] = frame));
    const [up, down] = [rises, falls].map((marks) => means((cell) => Number(frame - marks[cell]! < WINDOW))) as [number[], number[]];
    lights(means((cell) => grid[cell]!)).forEach((turn, index) => turn && states[index]!.lights.push(frame));
    const flashes = states.map((state, index) => {
      const [rising, falling, lead] = [up[index]!, down[index]!, index === 1 ? 1 : LEADS];
      const turn = rising >= AREA && rising > falling * lead ? 1 : falling >= AREA && falling > rising * lead ? -1 : 0;
      if (turn && turn !== state.last) {
        state.last = turn;
        state.marks.push(frame);
      }
      return { area: lately(state.marks, frame), light: lately(state.lights, frame) };
    });
    const worst = (key: "area" | "light") => Math.max(...flashes.slice(2).map((one) => one[key]));
    return { time: times[frame]!, whole: Math.max(flashes[0]!.area, flashes[0]!.light), field: worst("area"), light: worst("light"), motion: flashes[1]!.area };
  });
};

const COLUMNS = { whole: "whole picture", field: "any 10 degree field", light: "its mean light", motion: "picture with motion" };

const flash = async () => {
  let failed = false;
  console.log("  a flash: a quarter of the area gets lighter by 10 % of white and darker again, or the reverse. More than " + MOST + " in a second fail");
  console.log("  the mean light of a field may not change by 10 % of white more than " + MOST * 2 + " times in a second either");
  console.log("  a direction counts when it covers " + LEADS + " times the area of the other, because a figure moving past does both at once");
  for (const shape of shapes) {
    const parts = await walk(shape);
    const [wide, high] = SMALL[shape].map((size) => size / SIDE) as [number, number];
    const rows = parts.flatMap((part) => part.rows);
    const grids = parts.flatMap((part) => {
      const all = new Uint8Array(Buffer.from(part.grid, "base64"));
      return part.rows.map((_, index) => all.subarray(index * wide * high, (index + 1) * wide * high));
    });
    const found = flashesOf(grids, rows.map((row) => row.time), wide, high);
    console.log("  flashes in the worst second, " + shape + ", " + rows.length + " frames");
    const worst = (items: typeof found, key: keyof typeof COLUMNS) => items.reduce((most, item) => (item[key] > most[key] ? item : most));
    const line = (label: string, items: typeof found) => [label, ...(Object.keys(COLUMNS) as Array<keyof typeof COLUMNS>).flatMap((key) => [worst(items, key)[key], worst(items, key)[key] ? clock(worst(items, key).time) : "-"])];
    table([["scene", ...Object.values(COLUMNS).flatMap((title) => [title, "at"])], ...inScene(found).map(({ scene, items }) => line(scene.name, items)), line("film", found)]);
    failed ||= found.some((one) => Math.max(one.whole, one.field, one.light) > MOST);
  }
  return !failed;
};

const hitsOf = () => {
  const screams = song.hits("screams");
  const slow = screams.filter((hit, index) => Math.min(hit.sec - (screams[index - 1]?.sec ?? -9), (screams[index + 1]?.sec ?? 1e9) - hit.sec) > SCREAM);
  return { kick: song.hits("kick"), snare: song.hits("snare"), quakes: song.hits("quakes"), knock: song.hits("knock"), "slow screams": slow };
};

const sync = async () => {
  let failed = false;
  const parts = hitsOf();
  const all = [...new Set(Object.values(parts).flatMap((hits) => hits.map((hit) => hit.sec)))].toSorted((a, b) => a - b);
  const isMark = ({ still, seen }: Strike) => seen - still >= Math.max(MARK, still * 0.4);
  const late = (row: Strike) => {
    const [calm, ...bends] = row.bends;
    const step = isMark(row) ? 0 : bends.findIndex((bend) => Math.abs(bend - calm!) >= BEND);
    return step < 0 ? undefined : step / 240;
  };
  console.log("  a hit shows as new marks within 0.3 ms, or as the needle bowing by " + BEND + " px of 1080, when its line swings by about 2 px");
  for (const shape of shapes) {
    const results = await kept("strike", shape, (page, { start, end }) => page.evaluate(([times, w, h]) => (window as unknown as Probe).strikes(times, w, h), [all.filter((time) => time >= start && time < end), ...SMALL[shape]] as const));
    const strikes = new Map(results.flatMap((result) => result.rows).map((row) => [row.time, { ...row, late: late(row) }]));
    const frames = ({ time, late }: { time: number; late?: number }) => Math.ceil((time + late!) * 60 - 0.5 - 1e-6) + 0.5 - time * 60;
    const rowsOf = (hits: Array<{ sec: number }>) => hits.flatMap((hit) => strikes.get(hit.sec) ?? []);
    console.log("  from each hit to the middle of the first frame that shows it, " + shape + ", in frames at 60 fps");
    const unseen: string[] = [];
    table([
      ["part", "hits", "new marks", "needle and line", "nothing", "median", "most", "over " + SLOW, "pixels marked, median"],
      ...Object.entries(parts).map(([part, hits]) => {
        const rows = rowsOf(hits);
        const [marked, silent] = [rows.filter(isMark), rows.filter((row) => row.late === undefined)];
        const seen = rows.filter((row) => row.late !== undefined);
        const offsets = seen.map(frames).toSorted((a, b) => a - b);
        const over = seen.filter((row) => frames(row) > SLOW);
        const pixels = marked.map((row) => row.seen).toSorted((a, b) => a - b);
        failed ||= over.length > 0;
        for (const row of silent) unseen.push(part + " " + clock(row.time) + " " + sceneAt(row.time));
        for (const row of over) heard.push(shape + ": " + part + " at " + clock(row.time) + " shows after " + frames(row).toFixed(1) + " frames");
        const show = (value?: number) => (value === undefined ? "-" : value.toFixed(2));
        return [part, rows.length, marked.length, seen.length - marked.length, silent.length, show(offsets[offsets.length >> 1]), show(offsets.at(-1)), over.length, pixels[pixels.length >> 1] ?? "-"];
      }),
    ]);
    if (unseen.length) console.log("  nothing visible at: " + unseen.slice(0, 40).join(", ") + (unseen.length > 40 ? " and " + (unseen.length - 40) + " more" : ""));
    console.log("  hits that leave a new mark, " + shape);
    const count = (rows: Strike[]) => (rows.length ? rows.filter(isMark).length + " of " + rows.length : "-");
    table([["scene", ...Object.keys(parts)], ...scenes.map((scene) => [scene.name, ...Object.values(parts).map((hits) => count(rowsOf(hits).filter((row) => sceneAt(row.time) === scene.name)))])]);
  }
  return !failed;
};

const run = async () => {
  let failed = false;
  for (const shape of shapes) {
    const rows = (await walk(shape)).flatMap((part) => part.rows);
    console.log("  every frame at " + FPS + " fps, " + shape + ", " + rows.length + " frames");
    table([
      ["scene", "frames", "one colour", "JavaScript ms, most", "99 %", "indices, most", "at", "line points, most"],
      ...inScene(rows).map(({ scene, items }) => {
        const spent = items.map((item) => item.spent).toSorted((a, b) => a - b);
        const heavy = items.reduce((most, item) => (item.indices > most.indices ? item : most));
        const flat = items.filter((item) => item.flat);
        failed ||= flat.length > 0;
        for (const item of flat.slice(0, 5)) heard.push(shape + ": one colour at " + clock(item.time));
        return [scene.name, items.length, flat.length, spent.at(-1)!.toFixed(1), spent[Math.floor(spent.length * 0.99)]!.toFixed(1), heavy.indices.toLocaleString("en"), clock(heavy.time), Math.max(...items.map((item) => item.points)).toLocaleString("en")];
      }),
    ]);
  }
  return !failed;
};

const bright = async () => {
  let failed = false;
  for (const shape of shapes) {
    const folder = store + "stills-" + shape + "/";
    mkdirSync(folder, { recursive: true });
    const [w, h] = FULL[shape];
    const times = Array.from({ length: Math.floor(song.seconds / BRIGHT.step) }, (_, index) => (index + 1) * BRIGHT.step).filter((time) => time >= from && time <= to);
    if (times.length === 0) continue;
    const files = times.map((time) => {
      const used = scenes.filter((scene) => scene.from <= time && scene.to >= time).map((scene) => scene.name);
      return { time, end: "-" + time.toFixed(3).padStart(7, "0") + ".jpg", name: sum(used, w, h, time, renderer) + "-" + time.toFixed(3).padStart(7, "0") + ".jpg" };
    });
    await share(
      files.filter((file) => again || !existsSync(folder + file.name)),
      async (page, { time, end, name }) => {
        await page.evaluate(([w, h]) => (window as unknown as Probe).warm(w, h), [w, h] as const);
        const url = await page.evaluate(([time, w, h]) => (window as unknown as Probe).still(time, w, h), [time, w, h] as const);
        for (const old of readdirSync(folder)) if (old.endsWith(end)) rmSync(folder + old);
        writeFileSync(folder + name, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      },
      (done, all) => done % 20 === 0 && console.log("  stills " + shape + " " + done + "/" + all),
    );
    const told = spawnSync(process.execPath, [HOME + "lab/bright.ts", folder, BRIGHT.width[shape], String(BRIGHT.least), String(times[0]), String(times.at(-1))], { encoding: "utf8" });
    if (told.status !== 0) throw new Error(told.stderr);
    const lines = told.stdout.trim().split("\n");
    for (const line of lines.filter((line) => line.includes("WEAK"))) console.log("  " + line);
    console.log("  " + shape + ": " + lines.at(-1));
    failed ||= lines.some((line) => line.includes("WEAK"));
  }
  return !failed;
};

const CHECKS: Record<string, () => Promise<boolean>> = { order, flash, sync, run, bright };
const wanted = name === "all" ? Object.keys(CHECKS) : [name];
if (!wanted.every((one) => CHECKS[one])) throw new Error("check " + [...Object.keys(CHECKS), "all"].join(" | "));
const results: Array<[string, string]> = [];
for (const one of wanted) {
  const began = Date.now();
  console.log(one);
  heard.length = 0;
  const good = await CHECKS[one]!();
  for (const line of new Set(heard)) console.log("  " + line);
  results.push([one, (good && heard.length === 0 ? "ok" : "FAILED") + "  " + ((Date.now() - began) / 1000).toFixed(0) + " s"]);
}
for (const film of crew) await film.browser.close();
console.log(results.map(([one, state]) => one.padEnd(7) + state).join("\n"));
process.exit(results.every(([, state]) => state.startsWith("ok")) ? 0 : 1);
