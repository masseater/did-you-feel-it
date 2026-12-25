import { copyFile, mkdir } from "node:fs/promises";
import { existsSync, globSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SHARED = "/mnt/project-files/album/";
const HERE = fileURLToPath(new URL("../", import.meta.url));
const AT_ONCE = 16;

const tracks = process.argv.slice(2);
for (const track of tracks) if (!/^(0[1-9]|1[0-2])$/u.test(track)) throw new Error("曲番号は 01 から 12 です: " + track);
if (!existsSync(SHARED)) throw new Error("共有フォルダがありません。素材は各曲の npm run fetch でそろえます: " + SHARED);

const sounds = ["common/hand", "common/voice"].flatMap((folder) =>
  globSync(folder + "/**/*.{wav,flac,mp3,ogg}", { cwd: SHARED, exclude: ["**/node_modules/**"] }),
);
const materials = tracks.flatMap((track) =>
  globSync("tracks/" + track + "/assets/**/*", { cwd: SHARED }).filter((file) => statSync(join(SHARED, file)).isFile()),
);
const wanted = [...sounds, ...materials].filter((file) => !existsSync(join(HERE, file)));
const queue = [...wanted];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      await mkdir(dirname(join(HERE, file)), { recursive: true });
      await copyFile(join(SHARED, file), join(HERE, file));
    }
  }),
);
console.log(String(wanted.length) + " 個の素材を共有フォルダから写した");
