import { execFile } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { ASSETS } from "../source.ts";
import { DAYS, RECORDS, recordOf, startOf, stations, WINDOW_SEC, type Station } from "./stations.ts";

const curl = promisify(execFile);
const stamp = (ms: number): string => new Date(ms).toISOString().slice(0, 19);

const load = async (station: Station, day: number): Promise<void> => {
  const path = recordOf(station, day);
  if (existsSync(path)) return;
  const [network, name, place, channel] = station.name.split(".");
  const query = station.hours.map((hour) => [network, name, place === "" ? "--" : place, channel, stamp(startOf(day, hour)), stamp(startOf(day, hour) + WINDOW_SEC * 1000)].join(" ") + "\n").join("");
  await curl("curl", ["-sSf", "--retry", "6", "--retry-all-errors", "-m", "300", "-H", "Content-Type: text/plain", "--data-binary", query, "-o", path + ".part", station.server]);
  if (!existsSync(path + ".part")) writeFileSync(path + ".part", "");
  renameSync(path + ".part", path);
};

if (!existsSync(join(ASSETS, "ground/ground.flac"))) {
  for (const station of stations) {
    mkdirSync(join(RECORDS, station.folder), { recursive: true });
    const queue = Array.from({ length: DAYS }, (_, day) => day);
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let day = queue.shift(); day !== undefined; day = queue.shift()) await load(station, day);
      }),
    );
    console.log("取った " + station.name);
  }
}
