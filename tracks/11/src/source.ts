import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname;
export const ASSETS = join(ROOT, "assets");
export const SOURCES = join(ROOT, ".cache/source");
export const COMMON = new URL("../../../common/", import.meta.url).pathname;

export const download = (url: string, path: string, options: readonly string[] = []): string => {
  if (existsSync(path)) return path;
  mkdirSync(dirname(path), { recursive: true });
  execFileSync("curl", ["-sSfL", "--retry", "4", "--retry-all-errors", "-m", "1200", ...options, "-o", path + ".part", url], { stdio: "inherit" });
  renameSync(path + ".part", path);
  return path;
};
