import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, type Source } from "./sources.ts";

const ASSETS = fileURLToPath(new URL("../../assets/", import.meta.url));

const missing = SOURCES.filter(({ file }) => {
  const path = join(ASSETS, file);
  return !existsSync(path) || statSync(path).size === 0;
});

const download = async (source: Source): Promise<void> => {
  const response = await fetch(source.url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(String(response.status) + " " + source.url);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length === 0) throw new Error("空のファイルです: " + source.url);
  const path = join(ASSETS, source.file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
};

const queue = [...missing];
const failures: string[] = [];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let source = queue.shift(); source !== undefined; source = queue.shift()) {
      try {
        await download(source);
      } catch (cause) {
        failures.push(source.file + ": " + (cause instanceof Error ? cause.message : String(cause)));
      }
    }
  }),
);
console.log(String(missing.length - failures.length) + " 個を取り寄せた。もとからある " + String(SOURCES.length - missing.length) + " 個");
if (failures.length > 0) throw new Error("取り寄せられなかったもの\n" + failures.join("\n"));
