import { POINTS, readMotion } from "../stage/mocap/bvh.ts";
for (const id of process.argv.slice(3)) {
  const motion = readMotion(process.argv[2] + "/" + id + ".bvh");
  const wide = POINTS.length * 3;
  const out: string[] = [];
  const seconds = motion.count / motion.rate;
  for (let sec = 0.05; sec < seconds - 0.05; sec += Math.max(0.5, seconds / 26)) {
    const at = Math.floor(sec * motion.rate) * wide;
    out.push(sec.toFixed(1) + ":" + motion.places[at]!.toFixed(1) + "," + motion.places[at + 2]!.toFixed(1));
  }
  console.log(id, seconds.toFixed(1) + "s", out.join("  "));
}
