import { Cast } from "../../stage/src/cast.ts";
import type { Name } from "../../stage/src/people.ts";
import { glide, Track } from "../../stage/src/track.ts";
import { drumView, LAMP, LIGHT, SIZE, thickness, type Kit, type Layout } from "../frame.ts";
import { latest, needleOf } from "../needle.ts";
import { framed, meshOf, passed, poseOf, press, recorded, ruled, shifted, tones, wobble } from "./rings.ts";

type Loop = { name: Name; per: 20 | 30 | 60; part: string; force: number; flip?: 1 | -1; tall?: number };
type Shot = { zoom: number; turn: number; lean: number; reach: number; base: number };

const SLOTS = 60;
const SPACE = 340;
const AROUND = SLOTS * SPACE;
const RADIUS = AROUND / (Math.PI * 2);

const LOOPS: Loop[] = [
  { name: "raker", per: 30, part: "ride", force: 0.3 },
  { name: "elder", per: 30, part: "ghost", force: 0.5, flip: -1 },
  { name: "digger", per: 30, part: "breaks", force: 0.2 },
  { name: "washer", per: 30, part: "open", force: 0.4 },
  { name: "parent", per: 60, part: "ghost", force: 0.5 },
  { name: "strider", per: 30, part: "ride", force: 0.3, flip: -1 },
  { name: "walker", per: 30, part: "kick", force: 0.8 },
  { name: "runner", per: 20, part: "hat", force: 0.25 },
  { name: "dancer", per: 30, part: "lead", force: 0.6, flip: -1 },
  { name: "marcher", per: 30, part: "kick", force: 0.8, tall: 690 },
  { name: "chopper", per: 60, part: "snare", force: 1.4, tall: 800 },
  { name: "child", per: 30, part: "open", force: 0.4 },
  { name: "stooped", per: 30, part: "kick", force: 0.8 },
  { name: "sweeper", per: 60, part: "breaks", force: 0.2, flip: -1 },
  { name: "limper", per: 30, part: "ghost", force: 0.5 },
  { name: "partner", per: 30, part: "lead", force: 0.6, flip: -1 },
  { name: "commuter", per: 30, part: "hat", force: 0.25 },
  { name: "painter", per: 30, part: "ride", force: 0.3 },
];

export const zoetrope = (kit: Kit) => {
  const { song, moves, stage } = kit;
  const { gl } = stage;
  const from = song.at(146);
  const land = song.at(148);
  const go = song.at(148, 4);
  const to = song.at(156);
  const needle = needleOf(song);
  const bass = song.hits("bass", { from: land, to });
  const settles = bass.filter((note) => note.tag === "settle").map((note) => note.sec);
  const steps = [...song.hits("screams", { from, to }).map((hit) => hit.sec), land, ...tones(bass.filter((note) => note.tag !== "settle" && note.sec > go)).map((tone) => tone.sec)].sort((a, b) => a - b);
  const snare = song.hits("snare", { from, to });
  const back = snare.filter((hit) => hit.sec > song.at(154)).map((hit) => hit.sec);
  const track = new Track(from - 9, to + 0.3, (sec) => (settles.some((stop) => sec > stop && sec < stop + song.step * 7) ? 60 : 520));
  const line = recorded(track, (sec) => song.wave(sec), { every: 3 });
  const points = line.table(gl);
  const rule = ruled(AROUND, 60);
  const ruledPoints = rule.table(gl);

  let y = 0;
  const rows = LOOPS.map((loop) => {
    const cast = new Cast();
    const { name, per, flip = 1 } = loop;
    for (let slot = 0; slot < per; slot++) press(cast, { pose: poseOf(moves, name, slot / per), x: slot * SPACE, size: 1, flip, birth: from - 10, until: to + 10, look: { bold: 2.9, thin: 2.9, body: 1, fade: 1 } });
    const row = { ...loop, y, cast, hits: song.hits(loop.part, { from: go - 0.01, to }), poses: cast.table(gl), near: meshOf(name, 4), far: meshOf(name, 1) };
    y += loop.tall ?? 655;
    return row;
  });
  const HOME = rows.findIndex((row) => row.name === "walker");

  const shot = (now: number, layout: Layout): Shot => {
    const pick = (wide: number, tall: number) => (layout.tall ? tall : wide);
    if (now < land) {
      const hits = passed(steps, now);
      return { zoom: glide(pick(1.1, 1.15), pick(0.205, 0.168), Math.min(1, Math.max(0, (hits - 1) / 7))), turn: pick(0.56, 0.5), lean: 0.09, reach: 5, base: HOME };
    }
    if (now < go) return { zoom: pick(0.66, 0.62), turn: pick(0.44, 0.34), lean: 0.4, reach: 2.6, base: HOME };
    if (now < song.at(150)) return { zoom: glide(pick(0.36, 0.33), pick(0.27, 0.25), 1 - Math.exp(-(now - go) / 0.06)), turn: pick(0.58, 0.5), lean: 0.44, reach: 2.4, base: HOME };
    if (now < song.at(152)) return { zoom: pick(0.56, 0.5), turn: 0.36, lean: 0.05, reach: 5, base: HOME + 1 };
    if (now < song.at(154)) return { zoom: pick(0.25, 0.23), turn: pick(0.58, 0.5), lean: -0.42, reach: 2.6, base: HOME + 3 };
    const pushes = passed(back, now);
    const eased = pushes + Math.exp(-(now - (back[pushes - 1] ?? 0)) / 0.05) * (pushes > 0 ? -1 : 0);
    return { zoom: glide(pick(0.25, 0.23), pick(0.125, 0.15), eased / back.length), turn: pick(0.56, 0.5), lean: 0.12, reach: 4.6, base: HOME };
  };

  return {
    from,
    draw: (now: number, layout: Layout) => {
      const { zoom, turn, lean, reach, base } = shot(now, layout);
      const taken = passed(steps, now);
      const stop = settles.findLast((sec) => sec <= now && now < sec + song.step * 7);
      const place = taken * SPACE + (stop === undefined ? 0 : wobble(now - stop, 170));
      const low = rows[base]!.y;
      const view = drumView(layout, [place, low], { zoom, radius: RADIUS, turn, lean, reach });
      const thick = thickness(zoom);
      const shared = { size: stage.size, now, grain: stage.grain.texture };
      const beat = latest(snare, now);
      const snap = beat ? beat.vel * Math.exp(-(now - beat.sec) / 0.1) : 0;
      const tick = Math.exp(-(now - (steps[taken - 1] ?? from)) / 0.08);
      const rate = taken < 2 ? 0 : 1 / Math.max(0.02, steps[taken - 1]! - steps[taken - 2]!);
      const bare = now < land ? tick * Math.max(0, 1 - rate / 16) * 0.8 : now < go ? 1.5 : 1.5 * Math.exp(-(now - go) / 0.12);
      stage.begin();
      for (const row of rows) {
        const mine = shifted(view, 0, row.y);
        const still = { ...mine, at: [0, mine.at[1]] as [number, number] };
        const home = row === rows[base];
        if (home) stage.trace.draw({ ...shared, view: { ...mine, at: [track.x(now), mine.at[1]] }, points, first: passed(line.births, now - 14), last: line.upTo(now), step: zoom < 0.5 ? 2 : 1, line: { width: 2 * thick, swing: 26, press: 0.3, shade: 1 }, soft: 40 });
        stage.trace.draw({ ...shared, view: home ? still : { ...still, at: [RADIUS * (turn + 1.6), still.at[1]] }, points: ruledPoints, first: 0, last: home ? Math.ceil((RADIUS * 1.2) / 60) : Math.ceil((RADIUS * 3.2) / 60), line: { width: 1.6 * thick, press: 0.3, shade: 1 } });
        const hit = latest(row.hits, now);
        const pulse = Math.max(snap * 0.85, hit ? hit.vel * Math.exp(-(now - hit.sec) / 0.085) * row.force : 0, bare);
        for (let turnOver = 0; turnOver < SLOTS / row.per; turnOver++) {
          const placed = shifted(mine, turnOver * row.per * SPACE, 0);
          const which = framed(row.cast, now, placed, layout, { tall: 900 });
          stage.cast.draw({ ...shared, view: placed, poses: row.poses, mesh: zoom > 0.4 ? row.near : row.far, which, ink: { width: thick * (1 + pulse), veil: 0.95, press: 0.3 }, light: LIGHT });
        }
      }
      stage.finish({ ...view, at: [0, low] }, { bottom: -1e5, top: 1e5, soft: 30, ash: 1, needle: needle(now, layout, zoom), lamp: LAMP });
    },
  };
};
