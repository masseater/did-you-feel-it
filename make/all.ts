import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ORDER } from "./order.ts";

type Package = { scripts?: Record<string, string>; dependencies?: unknown; devDependencies?: unknown };

const HERE = fileURLToPath(new URL("../", import.meta.url));
const run = (folder: string, command: string, ...args: string[]): void => {
  console.log("\n== " + folder + "  " + [command, ...args].join(" "));
  execFileSync(command, args, { cwd: join(HERE, folder), stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1" } });
};
const install = (folder: string): void => run(folder, "npm", "install", "--no-audit", "--no-fund");

const numbers = ORDER.map(({ track }) => String(track).padStart(2, "0"));
const wanted = process.argv.slice(2);
for (const number of wanted) if (!numbers.includes(number)) throw new Error("曲番号は 01 から 12 です: " + number);

const songs = numbers
  .filter((number) => wanted.length === 0 || wanted.includes(number))
  .map((number) => {
    const folder = join("tracks", number);
    const { scripts = {}, dependencies, devDependencies } = JSON.parse(readFileSync(join(HERE, folder, "package.json"), "utf8")) as Package;
    for (const name of ["fetch", "build"]) if (scripts[name] === undefined) throw new Error(folder + "/package.json に " + name + " がありません");
    return { folder, installs: dependencies !== undefined || devDependencies !== undefined, steps: ["fetch", "quotes", "build"].filter((name) => scripts[name] !== undefined) };
  });

install("common/seismic");
if (!existsSync(join(HERE, "common/hand/knock"))) run("common/hand", "node", "fetch.ts");
if (!existsSync(join(HERE, "common/voice/did-you-feel-it.wav"))) {
  install("common/voice");
  run("common/voice", "node", "make.ts");
}
for (const { folder, installs, steps } of songs) {
  if (installs) install(folder);
  for (const step of steps) run(folder, "npm", "run", step);
}
if (wanted.length === 0) for (const step of ["make/release.ts", "make/parts.ts"]) run(".", "node", step);
