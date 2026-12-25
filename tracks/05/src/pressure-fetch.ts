import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

Object.assign(globalThis, {
  HTMLElement: class {},
  customElements: { define: () => undefined, get: () => undefined },
});
const { miniseed } = await import("seisplotjs");

const START = "2022-01-14T12:00:00";
const END = "2022-01-21T12:00:00";
const PASCAL_ZERO = 80000;
const PASCAL_PER_COUNT = 0.007362;

const query = new URLSearchParams({ net: "IU", sta: "MAJO", loc: "31", cha: "LDO", starttime: START, endtime: END });
const answer = await fetch("https://service.earthscope.org/fdsnws/dataselect/1/query?" + query.toString());
if (!answer.ok) throw new Error("気圧の記録を取れません: " + String(answer.status));
const records = miniseed.parseDataRecords(await answer.arrayBuffer());

const from = Date.parse(START + "Z") / 1000;
const pressure = new Float32Array(Date.parse(END + "Z") / 1000 - from).fill(Number.NaN);
for (const record of records) {
  const at = Math.round(record.header.startTime.toMillis() / 1000 - from);
  record.decompress().forEach((count: number, index: number) => {
    if (at + index >= 0 && at + index < pressure.length) pressure[at + index] = PASCAL_ZERO + PASCAL_PER_COUNT * count;
  });
}
let missing = 0;
let held = pressure.find((value) => !Number.isNaN(value)) ?? 0;
for (let index = 0; index < pressure.length; index += 1) {
  if (Number.isNaN(pressure[index]!)) {
    pressure[index] = held;
    missing += 1;
  } else {
    held = pressure[index]!;
  }
}

const folder = fileURLToPath(new URL("../assets/pressure/", import.meta.url));
mkdirSync(folder, { recursive: true });
writeFileSync(folder + "majo.f32", Buffer.from(pressure.buffer));
console.log("松代の気圧 " + String(pressure.length) + " 秒ぶん、欠けは " + String(missing) + " 秒");
