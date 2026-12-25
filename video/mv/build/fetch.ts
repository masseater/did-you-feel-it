import { mkdirSync, writeFileSync } from "node:fs";
import { orders } from "./orders.ts";

const [out] = process.argv.slice(2);
mkdirSync(out!, { recursive: true });
const names = [...new Set(orders.map((order) => order.from))];
for (const name of names) {
  const folder = name.split("_")[0]!.padStart(3, "0");
  const answer = await fetch(`https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/${folder}/${name}.bvh`);
  if (!answer.ok) throw new Error(name + " " + answer.status);
  writeFileSync(out + "/" + name + ".bvh", new Uint8Array(await answer.arrayBuffer()));
}
console.log(names.length + " files");
