import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export type Pack = { code: string; graph: Map<string, string[]> };

export const pack = async (entry: string, options: { small?: boolean } = {}): Promise<Pack> => {
  const graph = new Map<string, string[]>();
  const result = await build({
    configFile: false,
    root: ROOT,
    logLevel: "error",
    build: { write: false, modulePreload: false, minify: options.small ?? false, rolldownOptions: { input: entry, output: { format: "iife", codeSplitting: false } } },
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
  return { code, graph };
};

export const data = (name: string) => readFileSync(ROOT + "mv/data/" + name).toString("base64");

export const launch = (args: string[] = []) => chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...args] });
export type Browser = Awaited<ReturnType<typeof launch>>;
export type Page = Awaited<ReturnType<Browser["newPage"]>>;

export const flags = (args: string[]) => {
  const rest = [...args];
  return {
    text: (name: string, fallback: string) => {
      const index = rest.indexOf("--" + name);
      return index < 0 ? fallback : rest.splice(index, 2)[1]!;
    },
    number: (name: string, fallback: number) => {
      const index = rest.indexOf("--" + name);
      return index < 0 ? fallback : Number(rest.splice(index, 2)[1]!);
    },
    on: (name: string) => {
      const index = rest.indexOf("--" + name);
      if (index < 0) return false;
      rest.splice(index, 1);
      return true;
    },
    rest,
  };
};
