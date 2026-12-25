import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "vite";
import { Song } from "../src/song.ts";

export const HOME = resolve(import.meta.dirname, "..") + "/";

export const PLACES = { "song.bin": HOME + "data/song.bin", "clips.bin": HOME + "stage/clips.bin" };
const TRACKS = [HOME + "../../tracks/02", "/mnt/project-files/album/tracks/02"];

export type Pack = { code: string; graph: Map<string, string[]>; prints: Map<string, string> };

const digest = (...parts: Array<string | Buffer>) => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex");
};

export const pack = async (entry: string, options: { small?: boolean } = {}): Promise<Pack> => {
  const graph = new Map<string, string[]>();
  const result = await build({
    configFile: false,
    root: HOME,
    logLevel: "error",
    build: { write: false, modulePreload: false, minify: options.small ?? false, rolldownOptions: { input: resolve(HOME, entry), output: { format: "iife", codeSplitting: false } } },
    plugins: [
      {
        name: "graph",
        buildEnd() {
          for (const id of this.getModuleIds()) graph.set(id, [...(this.getModuleInfo(id)?.importedIds ?? [])]);
        },
      },
    ],
  });
  const output = (Array.isArray(result) ? result[0]! : result) as { output: Array<{ type: string; code?: string }> };
  const code = output.output.find((one) => one.type === "chunk")?.code;
  if (!code) throw new Error("pack " + entry);
  const files = [...graph.keys()].filter((file) => existsSync(file));
  return { code, graph, prints: new Map(files.map((file) => [file, digest(readFileSync(file, "utf8").replaceAll(/(from\s+")[^"]*\//g, "$1"))])) };
};

export const data = (name: keyof typeof PLACES) => readFileSync(PLACES[name]).toString("base64");

export const readSong = () => {
  const raw = readFileSync(PLACES["song.bin"]);
  return new Song(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
};

export const songFile = (track: string, ...names: string[]) => {
  const found = names.flatMap((name) => [...(track ? [track] : []), ...TRACKS].map((place) => resolve(place, "out", name))).find((file) => existsSync(file));
  if (!found) throw new Error("no " + names.join(" or ") + ", pass --track <folder of track 2>");
  return found;
};

for (const name of ["SIGINT", "SIGTERM"] as const) process.once(name, () => setTimeout(() => process.exit(1), 1000));

const chromium = () => {
  for (const place of [import.meta.url, "/"]) {
    try {
      return (createRequire(place)("playwright") as typeof import("playwright")).chromium;
    } catch {}
  }
  throw new Error("this step needs Playwright: npm install --no-save playwright && npx playwright install chromium");
};

export const launch = async (args: string[] = []) => chromium().launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...args] });
export type Browser = Awaited<ReturnType<typeof launch>>;
export type Page = Awaited<ReturnType<Browser["newPage"]>>;

const HARMLESS = /GPU stall due to ReadPixels/;

export const openFilm = async (code: string, heard: (text: string) => void) => {
  const browser = await launch();
  const page = await browser.newPage();
  page.on("pageerror", (error) => heard(error.message));
  page.on("console", (message) => ["error", "warning"].includes(message.type()) && !HARMLESS.test(message.text()) && heard(message.text()));
  await page.setContent("<body></body>");
  await page.evaluate(([song, clips]) => Object.assign(window, { song, clips }), [data("song.bin"), data("clips.bin")] as const);
  await page.addScriptTag({ content: code });
  return { browser, page };
};

export const summer = ({ graph, prints }: Pack, entry: string, scenes: string[]) => {
  const fileOf = (name: string) => resolve(HOME, "src/scenes/" + name + ".ts");
  const reach = (from: string, stops: string[]) => {
    const found = new Set<string>();
    const visit = (file: string) => {
      if (found.has(file) || stops.includes(file) || !prints.has(file)) return;
      found.add(file);
      graph.get(file)?.forEach(visit);
    };
    visit(from);
    return [...found];
  };
  const shared = reach(resolve(HOME, entry), scenes.map(fileOf));
  const facts = Object.values(PLACES).map((file) => digest(readFileSync(file)));
  return (used: string[], ...rest: unknown[]) => {
    const files = new Set([...shared, ...used.flatMap((name) => reach(fileOf(name), []))]);
    return digest(...facts, ...[...files].map((file) => prints.get(file)!).toSorted(), JSON.stringify(rest)).slice(0, 16);
  };
};

export const flags = (args: string[]) => {
  const rest = [...args];
  const take = (name: string) => {
    const index = rest.indexOf("--" + name);
    return index < 0 ? undefined : rest.splice(index, 2)[1]!;
  };
  return {
    text: (name: string, fallback: string) => take(name) ?? fallback,
    number: (name: string, fallback: number) => Number(take(name) ?? fallback),
    on: (name: string) => {
      const index = rest.indexOf("--" + name);
      if (index >= 0) rest.splice(index, 1);
      return index >= 0;
    },
    rest,
  };
};
