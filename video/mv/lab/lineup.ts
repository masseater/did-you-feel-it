import { Cast } from "../stage/src/cast.ts";
import { engraved, type Prop } from "../stage/src/figure.ts";
import { clipOf, swingTool, toFloor, hang, holdCup, nod, oneHand, put, read, readMoves, strike, type Pose } from "../stage/src/pose.ts";
import { Stage } from "../stage/src/stage.ts";
import { flatView } from "../stage/src/view.ts";

const query = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
canvas.width = Number(query.get("w") ?? 1920);
canvas.height = Number(query.get("h") ?? 1080);
const moves = readMoves(await (await fetch("/stage/clips.bin")).arrayBuffer());
const stage = new Stage(canvas);
const rows = (query.get("rows") ?? "walk:cup,axe:axe").split(",").map((row) => row.split(":") as [string, string?]);
const across = Number(query.get("n") ?? 9);
const step = canvas.width / across;
const tall = canvas.height / rows.length;
const zoom = Math.min(tall / 700, step / 260);
const size = 330;
export const dress: Record<string, (pose: Pose) => Pose> = {
  cup: (pose) => holdCup(pose, { ripple: 0.05 }),
  axe: (pose) => swingTool(pose, 0.5),
  hammer: (pose) => oneHand(pose, "Right", 0.06, 0.24, 1.1),
  saw: (pose) => oneHand(pose, "Right", 0, 0.05, 0),
  broom: (pose) => toFloor(pose),
  rake: (pose) => toFloor(pose, { ahead: 0.95 }),
  suitcase: (pose) => hang(pose, "Right"),
  umbrella: (pose) => {
    const [x, y, z] = read(pose, "RightHand");
    put(pose, "PropA", [x + 0.04, y + 0.62, z]);
    put(pose, "PropB", [x + 0.05, y + 0.72, z]);
    put(pose, "PropC", [x + 0.14, y + 0.61, z]);
    return pose;
  },
  baby: (pose) => {
    const a = read(pose, "RightHand");
    const b = read(pose, "LeftHand");
    const c = read(pose, "RightForeArm");
    const spot: [number, number, number] = [(a[0] + b[0] + c[0]) / 3 + 0.03, (a[1] + b[1] + c[1]) / 3 + 0.08, (a[2] + b[2]) / 2];
    put(pose, "PropA", spot);
    put(pose, "PropB", [spot[0] - 0.02, spot[1] + 0.098, spot[2]]);
    put(pose, "PropC", [spot[0] + 0.098, spot[1] + 0.02, spot[2]]);
    return pose;
  },
  roller: (pose) => oneHand(pose, "Right", 0.04, 0.3, 0.4),
  cloth: (pose) => oneHand(pose, "Right", 0, 0.03, 0),
  headphones: (pose) => pose,
};
stage.begin();
rows.forEach(([name, prop], row) => {
  const cast = new Cast();
  const clip = clipOf(moves, name);
  for (let index = 0; index < across; index++) {
    const place = clip.loop ? index / across : ((index / (across - 1)) * clip.count) / clip.rate;
    const pose = strike(moves, name, place);
    if (prop) dress[prop]!(pose);
    nod(pose, Number(query.get("nod") ?? 0.1));
    const drift = clip.loop ? 0 : read(pose, "Pelvis")[0];
    cast.expose({ pose, x: ((index + 0.5) * step) / zoom - drift * size, y: ((rows.length - row - 1) * tall + 26) / zoom, size, birth: 0, until: 1, bold: 2.6, thin: 2.6, body: 0.8 });
  }
  const view = flatView([0, 0], [0, 0], zoom);
  stage.cast.draw({ view, size: stage.size, now: 0.5, poses: cast.table(stage.gl), grain: stage.grain.texture, mesh: engraved(5, { prop: prop as Prop | undefined }), which: Array.from({ length: cast.count }, (_, index) => index), ink: { width: zoom ** -0.4, veil: 0.85, press: 0.3 }, light: [-0.6, 0.4, 0.5] });
});
stage.finish(flatView([0, 0], [0, 0], zoom), { bottom: -1000, top: 1e5, soft: 20, ash: 0, needle: { angle: 0, scale: 1, lift: 0, show: 0 } });
(window as unknown as { done: boolean }).done = true;
