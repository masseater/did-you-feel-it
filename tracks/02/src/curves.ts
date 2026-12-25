import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { at } from "../../../common/src/score.ts";
import { BAR, grid, MELTS } from "./plan.ts";
import { meltPulses, REAL, screamCurves } from "./screams.ts";

const OUT = fileURLToPath(new URL("../out/", import.meta.url));

const short = (value: number, digits: number): number => Number(value.toFixed(digits));

const meltCurves = (): Array<{ tag: string; points: Array<[sec: number, hz: number]> }> =>
  MELTS.map((melt) => ({
    tag: melt.tag,
    points: meltPulses(melt).map(({ sec, rate }): [number, number] => [short(sec, 4), short(rate, 3)]),
  }));

export const writeCurves = (): void => {
  mkdirSync(OUT, { recursive: true });
  const quietSec = grid.sec(at(BAR.drop2a - 1));
  writeFileSync(
    OUT + "curves.json",
    JSON.stringify({
      what: "打撃の速さ（毎秒の発数）の時間変化と、火山の記録と曲の時刻の対応",
      screams: screamCurves(),
      unravels: meltCurves(),
      record: {
        files: ["assets/scream.wav", "assets/scream-rdn.wav"],
        songSec: short(quietSec, 4),
        recordSec: REAL.endSec,
        speed: short(REAL.speed, 4),
        startsAtSongSec: short(grid.sec(at(BAR.build2)), 4),
        explodesAtSongSec: short(grid.sec(at(BAR.drop2a)), 4),
      },
    }),
  );
};

if (import.meta.main) writeCurves();
