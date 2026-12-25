import { Cast } from "../../stage/src/cast.ts";
import { BODY, engraved } from "../../stage/src/figure.ts";
import { holdCup, nod, plant, reach, read, strike, type Pose } from "../../stage/src/pose.ts";
import { Trace } from "../../stage/src/trace.ts";
import { glide, mix, smooth, Track } from "../../stage/src/track.ts";
import { drumView, gainOf, LAMP, LIGHT, seen, SIZE, thickness, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, stamp } from "../ink.ts";
import { latest, needleOf } from "../needle.ts";
import { merged, pulses, reel, shutterOf, sparse, type Frame } from "../reel.ts";
import type { Hit } from "../song.ts";
import { Walker } from "../walker.ts";

const RISE = 12;
const EASE = 0.052;
const AHEAD = 0.42;

const height = (midi: number) => (midi >= 60 ? (midi - 71) * RISE : midi === 47 ? 8 * RISE : (midi - 35) * RISE);

const sink = (pose: Pose, depth: number): Pose => {
  const feet = (["Left", "Right"] as const).map((side) => ({ side, ankle: read(pose, `${side}Foot`), bend: read(pose, `${side}Leg`), hip: read(pose, `${side}UpLeg`) }));
  const fixed = new Set<string>(["LeftFoot", "LeftToeBase", "LeftToeBaseEnd", "LeftHeel", "RightFoot", "RightToeBase", "RightToeBaseEnd", "RightHeel"]);
  BODY.forEach((joint, index) => {
    if (!fixed.has(joint)) pose[index * 3 + 1] = pose[index * 3 + 1]! - depth;
  });
  for (const { side, ankle, bend, hip } of feet) reach(pose, `${side}UpLeg`, `${side}Leg`, `${side}Foot`, ankle, [bend[0] - hip[0] + 0.5, 0.05, (bend[2] - hip[2]) * 0.3]);
  return pose;
};

export const terrain = ({ song, moves, stage }: Kit): Scene => {
  const { from, to, bar } = song.section("drop1a");
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const needle = needleOf(song);
  const back = 16 * song.bar;
  const start = from - back * 2;
  const around = walker.pace * song.bar * 16;
  const radius = around / (Math.PI * 2);
  const pitch = 760;
  const slope = pitch / around;

  const lead = song.hits("lead", { from, to });
  const bass = song.hits("bass", { from, to }).filter((hit) => hit.tag === "answer" || hit.tag === "settle");
  const loosen = song.hits("loosen", { from, to });
  const notes = [...lead, ...bass].sort((a, b) => a.sec - b.sec);
  const settling = bass.filter((hit) => hit.tag === "settle");
  const steps = [
    ...notes.map((hit) => ({ sec: hit.sec, level: height(hit.midi) })),
    ...loosen.map((hit, index) => ({ sec: hit.sec, level: -RISE * 1.5 * (index + 1) })),
    ...[43, 51].map((quiet) => ({ sec: song.at(quiet), level: 0 })),
  ].sort((a, b) => a.sec - b.sec);
  const level = (sec: number): number => {
    const at = sec < from - back ? sec + back * 2 : sec < from ? sec + back : sec;
    const index = steps.findLastIndex((step) => step.sec <= at);
    if (index < 0) return 0;
    const step = steps[index]!;
    const last = steps[index - 1]?.level ?? 0;
    const eased = mix(last, step.level, smooth(0, EASE, at - step.sec));
    const shaking = settling.findLast((hit) => hit.sec <= at && at < hit.sec + hit.long);
    if (!shaking) return eased;
    const since = at - shaking.sec;
    return eased + 46 * Math.sin(since * Math.PI * 2 * 5.8) * 0.5 ** (since * 5.8);
  };
  const track = new Track(start, to + 0.3, () => walker.pace, (sec, x) => -slope * x + level(sec));

  const landing = song.hits("quakes", { tag: "landing", from, to })[0]!;
  const boom = (sec: number) => (sec < landing.sec || sec > landing.sec + 0.5 ? 1 : 1 + 2.4 * Math.exp(-(sec - landing.sec) * 9));
  const line = groundTrace(track, song, { wave: (sec) => song.wave(sec < from ? sec + (sec < from - back ? back * 2 : back) : sec) * (sec < from ? 0.8 : boom(sec)) });

  const earth = new Trace();
  const ticks = [...song.hits("hat", { from: start, to }), ...song.hits("open", { from: start, to }), ...song.hits("breaks", { from: start, to })]
    .sort((a, b) => a.sec - b.sec);
  let previous = -1;
  for (const hit of ticks) {
    if (hit.sec - previous < 0.02) continue;
    previous = hit.sec;
    const x = track.x(hit.sec);
    const y = track.y(hit.sec);
    const long = 15 + 22 * hit.vel;
    for (let step = 0; step <= 4; step++) {
      const u = step / 4;
      earth.add(x - u * long * 0.72, y - 3 - u * long, 1.15 - 0.75 * u, hit.sec + u * 0.03);
    }
    earth.lift();
  }

  const spot = (sec: number): [number, number] => {
    const x = track.x(sec) - AHEAD * SIZE;
    return [x, -slope * x];
  };
  const kicks = song.hits("kick", { from: start, to });
  const weight = (sec: number) => {
    const hit = latest(kicks, sec + 1e-4);
    if (!hit) return 0;
    const since = sec - hit.sec;
    const heavy = Math.abs(hit.sec - landing.sec) < 0.01 ? 0.27 : 0.07;
    return heavy * hit.vel * (since < 0.03 ? 1 : Math.exp(-(since - 0.03) * 6));
  };
  const risen = lead.filter((hit) => hit.midi === 74 && hit.bar % 4 === 2 && hit.step > 13).map((hit) => hit.sec);
  const raised = (sec: number) => risen.reduce((most, at) => Math.max(most, smooth(at - 0.02, at + 0.12, sec) * (1 - smooth(at + 0.4, at + 1, sec))), 0);
  const climb = (sec: number): Pose => {
    const [x, y] = spot(sec);
    const pose = strike(moves, "walk", sec / walker.cycle + 0.1);
    const chest = read(pose, "Spine1")[1];
    plant(pose, (ahead) => (track.ground(x + ahead * SIZE) - y) / SIZE);
    sink(pose, weight(sec));
    holdCup(pose, { height: 1.05 + read(pose, "Spine1")[1] - chest, ripple: song.wave(sec) * 0.09 });
    return nod(pose, 0.1 + raised(sec) * 0.24);
  };

  const snare = song.hits("snare", { from, to });
  const cast = new Cast();
  const shown = (hit: Hit) => hit.sec > landing.sec + 0.01;
  const past: Frame[] = [];
  for (let sec = start; sec < from - 0.02; sec += song.step * 3) past.push({ sec, strong: Math.round((sec - start) / song.step) % 12 === 0 });
  const film: Frame[] = [];
  for (const hit of lead) if (shown(hit)) film.push({ sec: hit.sec });
  for (const hit of kicks) if (hit.sec > from && shown(hit) && hit.vel > 0.5 && !film.some((frame) => Math.abs(frame.sec - hit.sec) < 0.02)) film.push({ sec: hit.sec, weight: 0.85 });
  for (const hit of bass) for (const sec of pulses(hit.sec, hit.sec + hit.long, shutterOf(hit.midi))) film.push({ sec });
  for (const sec of sparse(song.hits("unravel", { tag: "unravel-1" }).map((hit) => hit.sec))) film.push({ sec });
  loosen.forEach((hit, index) => film.push({ sec: hit.sec, weight: 1.15 - index * 0.13 }));
  for (const sec of sparse(song.hits("screams", { tag: "scream-3" }).map((hit) => hit.sec))) film.push({ sec });
  film.sort((a, b) => a.sec - b.sec);
  const frames = merged(
    film.filter((frame, index) => index === 0 || frame.sec - film[index - 1]!.sec > 0.012),
    snare,
  );
  reel(cast, past, { pose: climb, spot, end: from, bold: 3, thin: 1.8, subs: 3 });
  stamp(cast, { sec: landing.sec, force: 1.4, pose: climb, spot, subs: 6, gap: 0.014, keep: 0.8, bold: 6.6, thin: 4.6, body: 1, fade: 0.5, hold: 0.09 });
  reel(cast, frames, { pose: climb, spot, end: to, bold: 3.3, thin: 1.95, trail: 1 });

  const near = engraved(6, { prop: "cup" });
  const macro = engraved(7, { prop: "cup", fine: 3 });
  const far = engraved(2, { prop: "cup" });
  const poses = cast.table(gl);
  const points = line.table(gl);
  const hatch = earth.table(gl);
  const strikes = song.hits("screams", { tag: "scream-3" });
  const end = -slope * track.x(to);

  const shot = (now: number, layout: Layout) => {
    const pick = (wide: number, tall: number) => (layout.tall ? tall : wide);
    if (now < song.at(bar + 4)) return { zoom: pick(1, 1.42), turn: 0.3, lean: 0.06 };
    if (now < song.at(bar + 6)) return { zoom: pick(2.5, 2.6), turn: 0.26, lean: 0.04 };
    if (now < song.at(bar + 8)) return { zoom: pick(0.94, 1.12), turn: 0.42, lean: 0.09 };
    if (now < song.at(bar + 12)) return { zoom: pick(0.52, 0.5), turn: 0.66, lean: 0.13 };
    const close = pick(5.2, 5.2);
    if (now < song.at(bar + 14)) return { zoom: close, turn: 0.17, lean: 0.03 };
    const index = strikes.findLastIndex((hit) => hit.sec <= now + 1e-4);
    const gap = (strikes[index + 1]?.sec ?? to) - (strikes[index]?.sec ?? now);
    const count = index < 0 ? 0 : index + smooth(0, Math.min(0.07, gap), now - strikes[index]!.sec);
    const u = Math.min(1, count / (strikes.length - 1));
    return { zoom: glide(close, pick(0.42, 0.38), u ** 0.8), turn: mix(0.17, 0.72, u), lean: mix(0.03, 0.14, u) };
  };

  return {
    from,
    to,
    draw: (now, layout) => {
      const { zoom, turn, lean } = shot(now, layout);
      const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius, turn, lean });
      const thick = thickness(zoom);
      const shared = { view, size: stage.size, now, grain: stage.grain.texture };
      const mesh = zoom > 1.8 ? macro : zoom > 0.75 ? near : far;
      stage.begin();
      stage.trace.draw({ ...shared, points: hatch, first: 0, last: earth.upTo(now), line: { width: 1.7 * thick, press: 0.45, shade: 1 }, tapered: true, seed: 4.7 });
      stage.trace.draw({ ...shared, points, first: Math.max(0, line.upTo(now) - 52000), last: line.upTo(now), step: zoom < 0.8 ? 3 : 1, line: { width: 2.3 * thick, swing: 27, press: 0.26, shade: 1 }, soft: 30 / Math.max(1, zoom) });
      stage.cast.draw({ ...shared, poses, mesh, which: seen(cast, now, view, layout), ink: { width: thick, veil: 0.9, press: 0.4 }, light: LIGHT });
      stage.finish(view, { bottom: end - 420, top: -slope * track.xs[0]! + 760, soft: 34, ash: 0, gain: gainOf(zoom), needle: needle(now, layout, zoom), lamp: LAMP });
    },
  };
};
