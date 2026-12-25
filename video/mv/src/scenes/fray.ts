import { Cast } from "../../stage/src/cast.ts";
import type { Name } from "../../stage/src/people.ts";
import { read } from "../../stage/src/pose.ts";
import { glide, smooth, Track } from "../../stage/src/track.ts";
import { drumView, LAMP, LIGHT, SIZE, thickness, type Kit, type Layout } from "../frame.ts";
import { latest, needleOf } from "../needle.ts";
import { framed, meshOf, passed, poseOf, press, recorded, ruled, shifted, wobble } from "./rings.ts";

type Fray = { bar: number; name: Name; cycle: number; aim: "ground" | "cup"; zoom: number; speed: [number, number, number]; before?: number; whole?: boolean; flip?: 1 | -1; rows?: Array<{ y: number; phase: number }>; ahead?: number };

export const fray = (kit: Kit, options: Fray) => {
  const { song, moves, stage } = kit;
  const { bar, name, cycle, aim, zoom, speed, before = 1.9, whole = aim === "ground", flip = 1, rows = [{ y: 0, phase: 0 }], ahead = 150 } = options;
  const { gl } = stage;
  const close = zoom > 2;
  const from = song.at(bar);
  const mid = song.at(bar + 1);
  const to = song.at(bar + 2);
  const cut = to - from;
  const needle = needleOf(song);
  const unravel = song.hits("unravel", { from, to });
  const loosen = song.hits("loosen", { from: mid, to });
  const snare = song.hits("snare", { from, to });
  const stop = bar === 144 ? loosen.at(-1)!.sec : to + 9;
  const track = new Track(from - before - 1, to + 0.3, (sec) => {
    const run = sec < from ? speed[0] : sec < mid ? glide(speed[0], speed[1], smooth(from + cut * 0.16, mid, sec)) : speed[2];
    return sec > stop - 0.05 ? run * Math.exp(-(sec - stop + 0.05) / 0.05) : run;
  });
  const sway = (sec: number) => wobble(sec - stop, 24);
  const roll = (sec: number) => track.x(sec) + sway(sec);
  const brisk = Math.max(...speed);
  const line = recorded(track, (sec) => song.wave(sec) * Math.min(1, ((track.x(sec + 0.01) - track.x(sec - 0.01)) * 50) / brisk) ** 0.9, { drift: sway, every: 1 });
  const points = line.table(gl);
  const rule = ruled(4000);
  const ruledPoints = rule.table(gl);

  const first = unravel[1]!.sec - unravel[0]!.sec;
  const lead = Array.from({ length: Math.round(before / first) }, (_, index) => from - (index + 1) * first).toReversed();
  const times = [...lead.map((sec) => ({ sec, loose: -1 })), ...unravel.map((hit) => ({ sec: hit.sec, loose: -1 })), ...loosen.map((hit, index) => ({ sec: hit.sec, loose: index }))];
  const strips = rows.map((row) => {
    const cast = new Cast();
    const place = (sec: number) => (sec - from) / (song.step * cycle) + row.phase;
    times.forEach(({ sec, loose }, index) => {
      const next = times[index + 1]?.sec ?? to + 1;
      const gap = next - sec;
      const open = smooth(0.022, 0.075, gap);
      const pose = poseOf(moves, name, place(sec), { lift: loose === 5 ? 0.2 : 0 });
      const spot: [number, number] = [roll(sec) - ahead, 0];
      if (aim === "cup") {
        const cup = read(pose, "PropA");
        spot[0] = roll(sec) - cup[0] * SIZE;
        spot[1] = -(cup[1] + 0.077) * SIZE;
      }
      const look = loose < 0 ? { bold: 3.6, thin: (whole ? 1.05 : 0.8) + open * 1.1, body: whole ? 0.75 : 0, fade: 0.07 } : { bold: close ? 4.3 - loose * 0.4 : 5.4 - loose * 0.5, thin: 3.2 - loose * 0.36, body: 0.95, fade: 0.1 };
      press(cast, { pose, x: spot[0], y: spot[1], size: 1, flip, birth: sec, until: sec + Math.min(gap, 0.09), look });
    });
    return { ...row, cast, poses: cast.table(gl) };
  });
  const near = meshOf(name, aim === "cup" ? 8 : 6, { fine: aim === "cup" ? 2 : 1, ...(close ? { neck: [3.4, 3.92] } : {}) });
  const far = meshOf(name, aim === "cup" ? 4 : 2);

  return {
    from,
    draw: (now: number, layout: Layout) => {
      const view = drumView(layout, [roll(now), 0], { zoom, radius: 4200, turn: 0.3, lean: 0.05 });
      const shared = { size: stage.size, now, grain: stage.grain.texture };
      const thick = thickness(zoom);
      const beat = latest(snare, now);
      const snap = beat ? beat.vel * Math.exp(-(now - beat.sec) / 0.11) * (close ? 0.3 : 1) : 0;
      const past = track.when(track.x(now) - (layout.w / view.zoom) * 1.1);
      stage.begin();
      for (const strip of strips) {
        const mine = shifted(view, 0, strip.y);
        const ground = () => {
          stage.trace.draw({ ...shared, view: { ...mine, at: [0, mine.at[1]] }, points: ruledPoints, first: 0, last: strip.y === 0 && aim === "cup" ? 0 : rule.count, line: { width: 1.2 * thick, press: 0.3, shade: 1 } });
          stage.trace.draw({ ...shared, view: mine, points, first: passed(line.births, past), last: line.upTo(now), line: { width: aim === "cup" ? 1.5 : 2.3, swing: aim === "cup" ? 15 : 27, press: 0.3, shade: 1 }, soft: 30 / Math.max(1, zoom) });
        };
        if (aim === "ground") ground();
        const which = framed(strip.cast, now, mine, layout, { since: past });
        const split = which.findIndex((one) => strip.cast.births[one]! >= mid - 0.001);
        const old = split < 0 ? which.slice(0, -1) : which.slice(0, split);
        const fresh = split < 0 ? which.slice(-1) : which.slice(split);
        stage.cast.draw({ ...shared, view: mine, poses: strip.poses, mesh: far, which: old, ink: { width: thick * (1 + snap * 0.7), veil: 0.92, press: 0.3 }, light: LIGHT });
        stage.cast.draw({ ...shared, view: mine, poses: strip.poses, mesh: near, which: fresh, ink: { width: thick * (1 + snap * 0.9), veil: 0.95, press: 0.3 }, light: LIGHT });
        if (aim === "cup") ground();
      }
      stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: 1, needle: needle(now, layout, zoom), lamp: LAMP });
    },
  };
};
