import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Song } from "../src/song.ts";
import { flags, HOME, openFilm, pack, summer } from "./rig.ts";

type Shape = "wide" | "tall";
type Scene = { name: string; from: number; to: number };
type Row = { time: number; spent: number; indices: number; points: number; flat: boolean };
type Strike = { time: number; late?: number; seen: number; still: number };
type Order = [number, number, number];
type Probe = {
  scenes: Scene[];
  renderer: string;
  warm: (w: number, h: number) => void;
  prints: (orders: Order[]) => string[];
  apart: (time: number, w: number, h: number, before: Order[]) => { count: number; most: number };
  walk: (times: number[], w: number, h: number, side: number) => { grid: string; rows: Row[]; failure: string };
  strikes: (times: number[], w: number, h: number) => { rows: Strike[]; failure: string };
  still: (time: number, w: number, h: number) => string;
};

const SMALL: Record<Shape, [number, number]> = { wide: [384, 216], tall: [216, 384] };
const FULL: Record<Shape, [number, number]> = { wide: [1920, 1080], tall: [1080, 1920] };
const SIDE = 4;
const FPS = 30;
const SPAN = 8;
const BRIGHT = { width: { wide: "328", tall: "183" }, least: 170, step: 2 };
const MOST = 3;
const SCREAM = 1 / 12;

const [name = "all", ...rest] = process.argv.slice(2);
const { text, number, on } = flags(rest);
const shapes = text("shape", "wide,tall").split(",") as Shape[];
const workers = number("workers", 1);
const again = on("again");
const store = HOME + "dist/check/";
mkdirSync(store, { recursive: true });

const raw = readFileSync(HOME + "data/song.bin");
const song = new Song(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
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

const flashesOf = (grids: Uint8Array[], times: number[], wide: number, high: number) => {
  const count = wide * high;
  const [top, low, way] = [new Uint8Array(grids[0]!), new Uint8Array(grids[0]!), new Int8Array(count)];
  const lately = [1, -1].map(() => new Int32Array(count).fill(-99));
  const turns = Array.from({ length: FPS }, () => new Uint8Array(count));
  const second = new Uint8Array(count);
  const fields = [{ x: 0, y: 0, wide, high, whole: true }];
  const [w, h] = [Math.round(wide / 3), Math.round(high / 3)];
  for (let y = 0; y + h <= high; y += 3) for (let x = 0; x + w <= wide; x += 3) fields.push({ x, y, wide: w, high: h, whole: false });
  const states = fields.map(() => ({ last: 0, marks: [] as number[] }));
  const found: Array<{ time: number; whole: number; field: number }> = [];
  const area = new Int32Array((wide + 1) * (high + 1));
  const sumOf = (test: (cell: number) => number) => {
    for (let y = 0, cell = 0; y < high; y++) for (let x = 0; x < wide; x++, cell++) area[(y + 1) * (wide + 1) + x + 1] = test(cell) + area[y * (wide + 1) + x + 1]! + area[(y + 1) * (wide + 1) + x]! - area[y * (wide + 1) + x]!;
    return fields.map((one) => (area[(one.y + one.high) * (wide + 1) + one.x + one.wide]! - area[one.y * (wide + 1) + one.x + one.wide]! - area[(one.y + one.high) * (wide + 1) + one.x]! + area[one.y * (wide + 1) + one.x]!) / one.wide / one.high);
  };
  grids.forEach((grid, frame) => {
    const slot = turns[frame % FPS]!;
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
    const up = sumOf((cell) => Number(frame - lately[0]![cell]! < 3));
    const down = sumOf((cell) => Number(frame - lately[1]![cell]! < 3));
    const together = states.map((state, index) => {
      const turn = up[index]! >= 0.25 && up[index]! > down[index]! * 2 ? 1 : down[index]! >= 0.25 && down[index]! > up[index]! * 2 ? -1 : 0;
      if (turn && turn !== state.last) {
        state.last = turn;
        state.marks.push(frame);
      }
      while (state.marks[0]! <= frame - FPS) state.marks.shift();
      return state.marks.length / 2;
    });
    const each = states.map(() => 0);
    if (frame % 3 === 0) for (let level = 1; level < 40; level++) {
      const shares = sumOf((cell) => Number(second[cell]! >= level));
      if (!shares.some((share) => share >= 0.25)) break;
      shares.forEach((share, index) => share >= 0.25 && (each[index] = level / 2));
    }
    found.push({ time: times[frame]!, whole: Math.max(together[0]!, each[0]!), field: Math.max(...together, ...each) });
  });
  return found;
};

const flash = async () => {
  let failed = false;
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
    const worst = (items: typeof found, key: "whole" | "field") => items.reduce((most, item) => (item[key] > most[key] ? item : most));
    table([
      ["scene", "whole picture", "at", "worst 10 degree field", "at"],
      ...inScene(found).map(({ scene, items }) => {
        const [whole, field] = [worst(items, "whole"), worst(items, "field")];
        failed ||= whole.whole > MOST || field.field > MOST;
        return [scene.name, whole.whole.toFixed(1), clock(whole.time), field.field.toFixed(1) + (field.field > MOST ? " !" : ""), clock(field.time)];
      }),
    ]);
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
  for (const shape of shapes) {
    const results = await kept("strike", shape, (page, { start, end }) => page.evaluate(([times, w, h]) => (window as unknown as Probe).strikes(times, w, h), [all.filter((time) => time >= start && time < end), ...SMALL[shape]] as const));
    const strikes = new Map(results.flatMap((result) => result.rows).map((row) => [row.time, row]));
    const frames = ({ time, late }: Strike) => Math.ceil((time + late!) * 60 - 0.5) - time * 60;
    console.log("  first visible change after each hit, " + shape + ", in frames at 60 fps");
    const unseen: string[] = [];
    table([
      ["part", "hits", "seen", "median", "earliest", "latest", "over 2", "not seen"],
      ...Object.entries(parts).map(([part, hits]) => {
        const rows = hits.flatMap((hit) => strikes.get(hit.sec) ?? []);
        const seen = rows.filter((row) => row.late !== undefined);
        const offsets = seen.map(frames).toSorted((a, b) => a - b);
        const over = seen.filter((row) => Math.abs(frames(row)) > 2);
        failed ||= over.length > 0;
        for (const row of rows) if (row.late === undefined) unseen.push(part + " " + clock(row.time) + " " + sceneAt(row.time));
        for (const row of over) heard.push(shape + ": " + part + " at " + clock(row.time) + " is " + frames(row).toFixed(1) + " frames off");
        const show = (value?: number) => (value === undefined ? "-" : value.toFixed(2));
        return [part, rows.length, seen.length, show(offsets[offsets.length >> 1]), show(offsets[0]), show(offsets.at(-1)), over.length, rows.length - seen.length];
      }),
    ]);
    if (unseen.length) console.log("  no visible change: " + unseen.slice(0, 40).join(", ") + (unseen.length > 40 ? " and " + (unseen.length - 40) + " more" : ""));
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
  const tool = text("bright", resolve(HOME, "../lab/bright.ts"));
  if (!existsSync(tool)) throw new Error("no " + tool + ", pass --bright");
  for (const shape of shapes) {
    const folder = store + "stills-" + shape + "/";
    mkdirSync(folder, { recursive: true });
    const [w, h] = FULL[shape];
    const times = Array.from({ length: Math.floor(song.seconds / BRIGHT.step) + 1 }, (_, index) => index * BRIGHT.step).filter((time) => time >= from && time <= to);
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
    const told = spawnSync(process.execPath, [tool, folder, BRIGHT.width[shape], String(BRIGHT.least), String(from), String(to)], { encoding: "utf8" });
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
