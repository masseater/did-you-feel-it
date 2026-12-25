import { openSync, readdirSync, readSync, closeSync, statSync } from "node:fs";
const SR = 48000;
const spans = process.argv.slice(2).map((item) => item.split("-").map(Number) as [number, number]);
for (const dir of ["part", "return"]) {
  const base = new URL("../.cache/" + dir + "/", import.meta.url).pathname;
  for (const name of readdirSync(base).filter((item) => item.endsWith(".f32"))) {
    const path = base + name;
    const half = statSync(path).size / 8;
    const fd = openSync(path, "r");
    const levels = spans.map(([from, to]) => {
      const count = Math.round((to - from) * SR);
      let total = 0;
      for (const side of [0, 1]) {
        const cut = new Float32Array(count);
        readSync(fd, Buffer.from(cut.buffer), 0, cut.byteLength, (side * half + Math.round(from * SR)) * 4);
        for (const value of cut) total += value * value;
      }
      return 10 * Math.log10(total / (2 * count) + 1e-14);
    });
    closeSync(fd);
    if (levels.some((level) => level > -90)) console.log((dir + "/" + name.replace(".f32", "")).padEnd(18), levels.map((level) => level.toFixed(1).padStart(7)).join(" "));
  }
}
