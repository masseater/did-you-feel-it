import { Cast } from "../../stage/src/cast.ts";
import { engraved } from "../../stage/src/figure.ts";
import { nod, put, read, strike, holdCup, type Pose } from "../../stage/src/pose.ts";
import { Trace } from "../../stage/src/trace.ts";
import { smooth, Track } from "../../stage/src/track.ts";
import { drumView, gainOf, heft, LAMP, LIGHT, ridge, seen, SIZE, thickness, voice, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, stamp } from "../ink.ts";
import { latest, needleOf } from "../needle.ts";
import { hushed } from "../question.ts";
import { Walker } from "../walker.ts";

type Shot = { from: number; draw: (now: number, layout: Layout) => void };

const WATER = 0.077;
const HOLD = 1.06;

export const fusion = ({ song, moves, stage }: Kit): Scene => {
  const { to, bar } = song.section("build1");
  const from = song.at(bar + 1);
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const needle = needleOf(song);
  const lead = song.hits("lead", { from, to });
  const snare = song.hits("snare", { from, to });
  const phrase = lead.filter((hit) => hit.midi === 74 && hit.bar % 4 === 3 && hit.step > 13).map((hit) => hit.sec);
  const raised = (sec: number) => phrase.reduce((most, at) => Math.max(most, smooth(at - 0.02, at + 0.12, sec) * (1 - smooth(at + 0.34, at + 0.9, sec))), 0);
  const beats = (since: number, until: number) => {
    const all = [...lead, ...snare].filter((hit) => hit.sec >= since - 1e-3 && hit.sec < until - 1e-3).sort((a, b) => a.sec - b.sec);
    return all.map((hit) => ({ sec: hit.sec, force: hit.midi ? hit.vel * 0.8 : 1, snare: !hit.midi }));
  };
  const carried = (sec: number, water: boolean): Pose => {
    const pose = strike(moves, "walk", sec / walker.cycle + 0.1);
    holdCup(pose, { height: HOLD });
    if (water) for (const [joint, dx, dy] of [["PropD", 0, 0], ["PropE", 0, 0.1], ["PropF", 0.1, 0]] as const) put(pose, joint, [dx, -60 + dy, 0]);
    return nod(pose, 0.1 + raised(sec) * 0.24);
  };

  const close = (since: number, until: number, options: { speed: number; aim: "cup" | "ground"; zoom: [number, number]; turn: number; lean: number; fine: number; inner: number; bold: number; around: number }): Shot => {
    const { speed, aim, zoom, turn, lean, fine, inner, bold, around } = options;
    const radius = around / (Math.PI * 2);
    const lead_ = (around * 0.62) / speed;
    const track = new Track(since - lead_, until + 0.3, () => speed, () => 0);
    const line = groundTrace(track, song, { blips: aim === "ground", wave: (sec) => song.wave(sec) });
    const cast = new Cast();
    const early = Array.from({ length: Math.floor(lead_ / (song.step * 3)) }, (_, index) => ({ sec: since - (index + 1) * song.step * 3, force: 0.7, snare: false })).reverse();
    for (const hit of [...early, ...beats(since, until)])
      stamp(cast, {
        sec: hit.sec,
        force: hit.force,
        pose: (sec) => carried(sec, aim === "cup"),
        spot: (sec) => {
          const pose = carried(sec, true);
          const cup = read(pose, "PropA");
          return aim === "cup" ? [track.x(sec) - cup[0] * SIZE, track.y(sec) - (cup[1] + WATER) * SIZE] : [track.x(sec) - 0.32 * SIZE, track.y(sec)];
        },
        subs: aim === "cup" ? 3 : 4,
        gap: 0.014,
        bold: bold * (hit.snare ? 1.35 : 1),
        thin: hit.snare ? 2.5 : 1.7,
      });
    const mesh = engraved(inner, { prop: "cup", fine });
    const poses = cast.table(gl);
    const points = line.table(gl);
    return {
      from: since,
      draw: (now, layout) => {
        const size = zoom[layout.tall ? 1 : 0];
        const view = drumView(layout, [track.x(now), track.y(now)], { zoom: size, radius, turn, lean });
        const shared = { view, size: stage.size, now, grain: stage.grain.texture };
        const ink = { width: 1, veil: 0.92, press: 0.34 };
        const trace = () => stage.trace.draw({ ...shared, points, first: 0, last: line.upTo(now), line: { width: aim === "cup" ? 1.5 : 2, swing: aim === "cup" ? 16 : 24, press: 0.3, shade: 1 }, soft: 26 });
        stage.begin();
        if (aim === "ground") trace();
        stage.cast.draw({ ...shared, poses, mesh, which: seen(cast, now, view, layout, { turns: 0.9, wide: 1 }), ink, light: LIGHT });
        if (aim === "cup") trace();
        stage.finish(view, { bottom: -1200, top: 1200, soft: 34, ash: 0, gain: gainOf(size), needle: needle(now, layout, size), lamp: LAMP });
      },
    };
  };

  const fuse = (since: number): Shot => {
    const screams = song.hits("screams", { tag: "scream-2" });
    const { halt, knock, asked, speed, rise } = hushed(song, { from, to, pace: walker.pace, scale: 43 });
    const around = walker.pace * song.bar * 9;
    const radius = around / (Math.PI * 2);
    const pitch = 640;
    const slope = pitch / around;
    const start = song.at(bar - 14);
    const track = new Track(start, to + 0.3, speed, (sec, x) => -slope * x + rise(sec), { writings: [asked.writing] });
    const kicks = song.hits("kick", { from: start, to: halt });
    const thump = (sec: number) => {
      const hit = latest(kicks, sec);
      const since = hit ? sec - hit.sec : 1;
      if (!hit || since > 0.2) return 0;
      return (0.55 + 0.95 * smooth(song.at(28), halt, hit.sec)) * Math.exp(-since * 24) * Math.sin(since * Math.PI * 2 * 24);
    };
    const jolted = (sec: number) => song.wave(sec) + thump(sec);
    const needle = needleOf(song, song.hits("snare"), jolted);
    const line = groundTrace(track, song, { wave: (sec) => (sec < halt ? jolted(sec) : 0), skip: asked.lifted });
    const marks = new Trace();
    asked.dots(marks, track, slope);

    const cast = new Cast();
    const place = (sec: number): [number, number] => {
      const x = track.x(sec) - 0.42 * SIZE;
      return [x, -slope * x];
    };
    const pose = (sec: number) => walker.at(Math.min(sec, halt), { head: 0.1 + raised(sec) * 0.24 });
    for (let sec = start; sec < song.at(26) - 0.01; sec += song.step * 3) stamp(cast, { sec, force: 0.7, pose, spot: place, subs: 4, bold: 2.8, thin: 1.7 });
    const shutters: Array<{ sec: number; force: number; snare: boolean; gap: number }> = [];
    let last = -1;
    screams.forEach((hit) => {
      if (hit.sec - last < 1 / 33) return;
      shutters.push({ sec: hit.sec, force: hit.vel, snare: false, gap: hit.sec - last });
      last = hit.sec;
    });
    for (const hit of snare.filter((one) => one.sec >= song.at(26))) {
      const near = shutters.find((one) => Math.abs(one.sec - hit.sec) < 0.02);
      if (near) near.snare = true;
      else shutters.push({ sec: hit.sec, force: 1, snare: true, gap: 0.2 });
    }
    shutters.sort((a, b) => a.sec - b.sec);
    shutters.forEach((shutter, index) => {
      const next = shutters[index + 1]?.sec ?? halt;
      const quick = smooth(0.2, 0.06, next - shutter.sec);
      const subs = quick < 0.2 ? 4 : 1;
      stamp(cast, {
        sec: shutter.sec,
        force: 0.8,
        pose,
        spot: place,
        subs,
        gap: Math.min(0.0165, (next - shutter.sec) / 5),
        bold: shutter.snare ? 3.6 : 2.9,
        thin: shutter.snare ? 2.5 : 1.75 - quick * 0.85,
        body: shutter.snare ? 0.8 : 0.8 - quick * 0.6,
        fade: 0.35 - quick * 0.27,
        hold: Math.max(0.02, Math.min(0.045, next - shutter.sec)),
      });
    });
    cast.expose({ pose: pose(halt), x: place(halt)[0], y: place(halt)[1], size: SIZE, birth: halt, until: knock, bold: 3, thin: 3, body: 1, fade: 0.2 });
    cast.expose({ pose: pose(halt), x: place(halt)[0] + 3, y: place(halt)[1] + 2, size: SIZE, birth: knock, until: to + 1, bold: 6.4, thin: 6.4, body: 1, fade: 0.2 });
    const mesh = engraved(6, { prop: "cup" });
    const far = engraved(3, { prop: "cup" });
    const near = engraved(7, { prop: "cup", fine: 1.6 });
    const poses = cast.table(gl);
    const points = line.table(gl);
    const dots = marks.table(gl);
    const end = track.y(to);
    const spoken = line.upTo(asked.from);
    const fresh = line.upTo(knock);
    return {
      from: since,
      draw: (now, layout) => {
        const stop = now < song.at(28) ? 0 : now < song.at(30) ? 1 : now < song.at(32) ? 2 : now < knock ? 3 : 4;
        const zoom = (layout.tall ? [0.62, 1.3, 2.7, 1.86, 1.02] : [0.6, 1.0, 2.05, 1.19, 1.0])[stop]!;
        const turn = [0.7, 0.44, 0.3, 0.36, 0.36][stop]!;
        const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius, turn, lean: [0.12, 0.09, 0.05, 0.07, 0.07][stop]! });
        const thick = thickness(zoom);
        const shared = { view, size: stage.size, now, grain: stage.grain.texture };
        stage.begin();
        stage.trace.draw({ ...shared, points: dots, first: 0, last: marks.count, line: { width: voice(zoom).width * 0.95, press: 0.22, shade: 1 }, tapered: true, seed: 3.1 });
        const drawn = line.upTo(now);
        const rough = { swing: 27, press: 0.3, shade: 1 };
        stage.trace.draw({ ...shared, points, first: stop === 4 ? fresh : Math.max(0, drawn - 24000), last: Math.min(drawn, spoken), step: zoom < 0.8 ? 2 : 1, line: { ...ridge(zoom, 2), ...rough }, soft: 30 });
        stage.trace.draw({ ...shared, points, first: spoken, last: drawn, line: { ...voice(zoom), ...rough }, soft: 30 });
        const which = seen(cast, now, view, layout, { since: stop === 4 ? halt - 1e-3 : undefined, wide: 1 });
        stage.cast.draw({ ...shared, poses, mesh: stop === 0 ? far : stop === 2 ? near : mesh, which, heft: heft(cast, which, now, zoom), ink: { width: thick, veil: 0.88, press: 0.4 }, light: LIGHT });
        stage.finish(view, { bottom: end - (stop === 4 ? 900 : 380), top: -slope * track.xs[0]! + 700, soft: 34, ash: 0, gain: gainOf(zoom), needle: needle(now, layout, zoom), lamp: LAMP });
      },
    };
  };

  const shots = [
    close(from, song.at(22), { speed: 210, aim: "cup", zoom: [6.6, 8], turn: 0.2, lean: 0.03, fine: 3, inner: 7, bold: 2.4, around: 2600 }),
    close(song.at(22), song.at(24), { speed: 330, aim: "cup", zoom: [3.7, 3.6], turn: 0.3, lean: 0.04, fine: 2, inner: 7, bold: 2.6, around: 3400 }),
    close(song.at(24), song.at(26), { speed: walker.pace, aim: "ground", zoom: [3.3, 3.2], turn: 0.3, lean: 0.04, fine: 2, inner: 7, bold: 2.7, around: 4200 }),
    fuse(song.at(26)),
  ];
  return { from, to, draw: (now, layout) => shots.findLast((shot) => now >= shot.from - 1e-4)!.draw(now, layout) };
};
