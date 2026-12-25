import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build } from "vite";

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");

export const HOME = resolve(import.meta.dirname, "..") + "/";
export const CLIPS = resolve(HOME, "../mv/stage/clips.bin");
export const SCORE = HOME + "data/trailer.bin";

export const launch = (args: string[] = []) => chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...args] });
export type Browser = Awaited<ReturnType<typeof launch>>;
export type Page = Awaited<ReturnType<Browser["newPage"]>>;

export const pack = async (entry: string, options: { small?: boolean } = {}) => {
  const result = await build({
    configFile: false,
    root: HOME,
    logLevel: "error",
    build: { write: false, modulePreload: false, minify: options.small ?? false, rolldownOptions: { input: resolve(HOME, entry), output: { format: "iife", codeSplitting: false } } },
  });
  const output = (Array.isArray(result) ? result[0]! : result) as { output: Array<{ type: string; code?: string }> };
  const code = output.output.find((one) => one.type === "chunk")?.code;
  if (!code) throw new Error("pack " + entry);
  return code;
};

export const coded = (file: string) => readFileSync(file).toString("base64");

export const digest = (...parts: Array<string | Buffer>) => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part);
  return hash.digest("hex");
};

export const flags = (args: string[]) => {
  const rest = [...args];
  const take = (name: string, cells: number) => {
    const index = rest.indexOf("--" + name);
    return index < 0 ? undefined : rest.splice(index, cells).at(-1);
  };
  return {
    text: (name: string, fallback: string) => take(name, 2) ?? fallback,
    number: (name: string, fallback: number) => Number(take(name, 2) ?? fallback),
    on: (name: string) => take(name, 1) !== undefined,
    rest,
  };
};
