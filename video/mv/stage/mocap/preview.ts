import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { POINTS, readMotion } from "./bvh.ts";

const [raw, out, ...wants] = process.argv.slice(2);
mkdirSync(out!, { recursive: true });
const { chromium } = createRequire("/")("playwright") as typeof import("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1500 } });
const rows: unknown[] = [];
for (const want of wants) {
  const [id, from = "0", to = "999"] = want.split(":");
  const motion = readMotion(raw + "/" + id + ".bvh");
  const first = Math.max(1, Math.round(Number(from) * motion.rate));
  const last = Math.min(motion.count - 1, Math.round(Number(to) * motion.rate));
  const poses: number[][] = [];
  const count = 22;
  for (let index = 0; index < count; index++) {
    const frame = Math.round(first + ((last - first) * index) / (count - 1));
    poses.push(Array.from(motion.places.subarray(frame * POINTS.length * 3, (frame + 1) * POINTS.length * 3)));
  }
  rows.push({ id, from: first / motion.rate, to: last / motion.rate, poses });
}
const per = 9;
for (let sheet = 0; sheet * per < rows.length; sheet++) {
  await page.setContent("<body style='margin:0;background:#111'><canvas id=c width=1800 height=1500></canvas>");
  await page.evaluate(
    ([rows, points]) => {
      const P = Object.fromEntries((points as string[]).map((name, index) => [name, index]));
      const pen = (document.getElementById("c") as HTMLCanvasElement).getContext("2d")!;
      const chains = [
        ["LeftArm", "LeftForeArm", "LeftHand", "LeftHandIndex1End"],
        ["LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToeBaseEnd"],
        ["Hips", "Spine", "Spine1", "Neck", "Neck1", "Head", "HeadEnd"],
        ["RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToeBaseEnd"],
        ["RightArm", "RightForeArm", "RightHand", "RightHandIndex1End"],
      ];
      (rows as Array<{ id: string; from: number; to: number; poses: number[][] }>).forEach((row, line) => {
        const base = (line + 1) * 164 - 10;
        let dx = 0;
        let dz = 0;
        for (const pose of row.poses) {
          dx += pose[P["RightArm"]! * 3]! - pose[P["LeftArm"]! * 3]!;
          dz += pose[P["RightArm"]! * 3 + 2]! - pose[P["LeftArm"]! * 3 + 2]!;
        }
        const turn = Math.atan2(dx, dz);
        const c = Math.cos(turn);
        const s = Math.sin(turn);
        let floor = 99;
        for (const pose of row.poses) for (let point = 0; point < points.length; point++) floor = Math.min(floor, pose[point * 3 + 1]!);
        pen.fillStyle = "#ff0";
        pen.font = "14px sans-serif";
        pen.fillText(row.id + "  " + row.from.toFixed(1) + "-" + row.to.toFixed(1), 4, base - 140);
        row.poses.forEach((pose, index) => {
          const x0 = 50 + index * 81;
          const root = pose[0]! * c - pose[2]! * s;
          const at = (name: string) => {
            const i = P[name]! * 3;
            return [x0 + (pose[i]! * c - pose[i + 2]! * s - root) * 80, base - (pose[i + 1]! - floor) * 80] as const;
          };
          chains.forEach((chain, kind) => {
            pen.strokeStyle = kind < 2 ? "#777" : "#fff";
            pen.lineWidth = kind < 2 ? 1 : 1.8;
            pen.beginPath();
            chain.forEach((name, step) => (step === 0 ? pen.moveTo(...at(name)) : pen.lineTo(...at(name))));
            pen.stroke();
          });
          const head = at("HeadEnd");
          pen.beginPath();
          pen.arc(head[0], head[1], 6, 0, 7);
          pen.stroke();
        });
      });
    },
    [rows.slice(sheet * per, (sheet + 1) * per), POINTS] as const,
  );
  await page.screenshot({ path: out + "/sheet" + sheet + ".png" });
}
await browser.close();
writeFileSync(out + "/list.txt", wants.join("\n"));
