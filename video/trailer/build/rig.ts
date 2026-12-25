import { createRequire } from "node:module";

const { chromium } = createRequire("/")("playwright") as typeof import("playwright");

export const launch = (args: string[] = []) => chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...args] });
export type Browser = Awaited<ReturnType<typeof launch>>;
export type Page = Awaited<ReturnType<Browser["newPage"]>>;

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
