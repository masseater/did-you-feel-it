import { join } from "node:path";
import { SOURCES } from "../source.ts";

export const DAYS = 182;
export const WINDOW_SEC = 90;
export const RECORDS = join(SOURCES, "ground");

export type Station = {
  folder: string;
  name: string;
  place: string;
  sensitivity: number;
  side: "left" | "right";
  server: string;
  hours: readonly number[];
};

export const stations: readonly Station[] = [
  {
    folder: "PALK",
    name: "II.PALK.10.BHZ",
    place: "スリランカ、パッレケレ",
    sensitivity: 2.00792e9,
    side: "left",
    server: "https://service.earthscope.org/fdsnws/dataselect/1/query",
    hours: [1, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  },
  {
    folder: "UCC",
    name: "BE.UCC..HHZ",
    place: "ベルギー、ブリュッセル",
    sensitivity: 3.0124e8,
    side: "right",
    server: "https://www.orfeus-eu.org/fdsnws/dataselect/1/query",
    hours: [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
  },
];

export const startOf = (day: number, hour: number): number => Date.UTC(2020, 1, 10 + day, hour, 30);
export const recordOf = (station: Station, day: number): string => join(RECORDS, station.folder, String(day).padStart(3, "0") + ".mseed");
