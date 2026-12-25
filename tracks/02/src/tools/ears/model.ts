import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FOLDER = fileURLToPath(new URL("../../../.cache/models/", import.meta.url));
const HUB = "https://huggingface.co/";

export const model = (name: string, address: string): string => {
  const path = FOLDER + name;
  if (existsSync(path)) return path;
  mkdirSync(dirname(path), { recursive: true });
  execFileSync("curl", ["-fsSL", "-o", path + ".part", HUB + address], { stdio: "inherit" });
  renameSync(path + ".part", path);
  return path;
};
