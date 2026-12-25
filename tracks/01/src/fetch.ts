import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FILES, urlOf, type FileRef } from "./sources.ts";

export const RAW = fileURLToPath(new URL("../.raw/", import.meta.url));

export const rawPath = (file: FileRef): string => join(RAW, file.source, file.path);

const download = async (file: FileRef): Promise<number> => {
  const path = rawPath(file);
  if (existsSync(path)) return 0;
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(urlOf(file)).catch(() => undefined);
    if (response?.status === 200) {
      const body = Buffer.from(await response.arrayBuffer());
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body);
      return body.length;
    }
    if (attempt === 4 || response?.status === 404) throw new Error(String(response?.status) + " " + urlOf(file));
    await new Promise((settle) => setTimeout(settle, 1000 * 2 ** attempt));
  }
};

export const fetchAll = async (): Promise<void> => {
  const queue = [...FILES];
  let bytes = 0;
  let count = 0;
  const failures: string[] = [];
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
        try {
          const size = await download(file);
          bytes += size;
          if (size > 0) count += 1;
        } catch (cause) {
          failures.push(String(cause));
        }
      }
    }),
  );
  console.log(String(FILES.length) + " ファイル中 " + String(count) + " を取得、" + (bytes / 1e6).toFixed(1) + " MB");
  if (failures.length > 0) throw new Error(failures.join("\n"));
};
