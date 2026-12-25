import { Cast } from "../../stage/src/cast.ts";
import type { Mesh } from "../../stage/src/figure.ts";
import type { Name } from "../../stage/src/people.ts";
import { glide, smooth, Track } from "../../stage/src/track.ts";
import type { Trace } from "../../stage/src/trace.ts";
import { drumView, gainOf, LAMP, LIGHT, ridge, SIZE, thickness, type Kit, type Layout, type Scene } from "../frame.ts";
import { latest, needleOf } from "../needle.ts";
import type { Hit } from "../song.ts";
import { AHEAD, framed, meshOf, passed, poseOf, press, recorded, ruled, shifted, shiver, tones, weigh, wobble, type Look, type Mark } from "./rings.ts";

type Plan = {
  name: Name;
  size: number;
  tall: number;
  flip?: 1 | -1;
  hits: Hit[];
  hz: number;
  last: number;
  swing: number;
  pulse: number;
  pace: (sec: number) => number;
  fresh: number[];
  fan: { subs: number; gap: number; turn: number; bold: number; thin: number; echo: number; faint: number; body: number };
  place?: (index: number, sub: number) => number;
};
type Row = Plan & { y: number; cast: Cast; leads: Set<number>; marks: Mark[]; poses: WebGLTexture; near: Mesh; mid: Mesh; far: Mesh; faint: Mesh; line: Trace; points: WebGLTexture };
type Shot = { zoom: number; radius: number; turn: number; lean: number; reach: number; base: number; angles: Partial<Record<Name, number>>; near?: boolean };

const UNISON = [5.6, 4.7, 3.9, 3.2, 2.7];

export const column = ({ song, moves, stage }: Kit): Scene => {
  const { from, to, bar } = song.section("drop1b");
  const { gl } = stage;
  const at = (bars: number, step = 0) => song.at(bar + bars, step);
  const part = (name: string) => song.hits(name, { from, to });
  const needle = needleOf(song);
  const kick = part("kick");
  const snare = part("snare");
  const scream = song.hits("screams", { tag: "scream-4" });
  const unravel = song.hits("unravel", { tag: "unravel-2" });
  const loosen = part("loosen");
  const first = loosen.filter((hit) => hit.sec < at(9));
  const second = loosen.filter((hit) => hit.sec >= at(9));
  const settles = part("bass").filter((hit) => hit.tag === "settle").map((hit) => hit.sec);

  const vigour = (sec: number) => (sec < at(4) ? 1 : sec < at(7) ? 1.5 : sec < at(10) ? 1.15 : sec < at(13) ? 1 : 0.45);
  const shoves = [...kick.map((hit) => ({ sec: hit.sec, far: 210 * hit.vel })), ...snare.map((hit) => ({ sec: hit.sec, far: 300 * hit.vel }))]
    .filter((shove) => shove.sec < at(7) || (shove.sec >= at(8) && shove.sec < at(15)))
    .sort((a, b) => a.sec - b.sec)
    .map((shove) => ({ sec: shove.sec, far: shove.far * vigour(shove.sec) * (settles.some((stop) => shove.sec > stop && shove.sec < stop + song.step * 7) ? 0.1 : 1) }));
  const speed = (sec: number) => {
    if (sec >= at(7) && sec < at(8)) return glide(420, 2100, smooth(at(7, 1), at(7, 8), sec));
    if (sec >= at(15)) return 2300;
    const stop = settles.findLast((one) => sec >= one - song.step && sec < one + song.step * 7);
    let sum = stop ? 330 * Math.exp(-(sec - stop + song.step) / 0.06) : sec < at(13) ? 330 : 330;
    for (const shove of shoves) {
      const since = sec - shove.sec;
      if (since < 0) break;
      if (since < 1) sum += (shove.far / 0.11) * Math.exp(-since / 0.11);
    }
    return sum;
  };
  const track = new Track(from - 6, to + 0.3, speed);
  const drift = (sec: number) => settles.reduce((sum, stop) => sum + (sec < stop + song.step * 7 ? wobble(sec - stop, 46) : 0), 0);
  const roll = (sec: number) => track.x(sec) + drift(sec);

  const plans: Plan[] = [
    { name: "digger", size: 0.86, tall: 560, hits: part("breaks"), hz: 44, last: 0.03, swing: 16, pulse: 0.1, pace: (sec) => sec / (song.step * 14), fresh: [4.6, 3.6, 2.8], fan: { subs: 1, gap: 0, turn: 0, bold: 2.6, thin: 1.1, echo: 0, faint: 0, body: 0.5 } },
    { name: "painter", size: 0.8, tall: 520, hits: part("ride"), hz: 60, last: 0.03, swing: 14, pulse: 0.2, pace: (sec) => sec / 1.6, fresh: [5, 4, 3.2], fan: { subs: 3, gap: 0.02, turn: 0.04, bold: 2.6, thin: 1.8, echo: 1.2, faint: 0.8, body: 0.8 } },
    { name: "parent", size: 0.86, tall: 510, flip: -1, hits: part("ghost"), hz: 30, last: 0.05, swing: 40, pulse: 0.2, pace: (sec) => sec / 3.4, fresh: [5, 4, 3.2], fan: { subs: 3, gap: 0.02, turn: 0.018, bold: 2.4, thin: 1.8, echo: 1.2, faint: 0.8, body: 0.8 } },
    { name: "walker", size: 1, tall: 640, hits: part("bass"), hz: 0, last: 0, swing: 27, pulse: 0, pace: (sec) => sec / (song.step * 12) + 0.1, fresh: [5.6, 4.4, 3.4], fan: { subs: 1, gap: 0, turn: 0, bold: 2.9, thin: 0.95, echo: 0, faint: 0, body: 0.25 } },
    { name: "marcher", size: 1.3, tall: 730, hits: kick, hz: 15, last: 0.11, swing: 70, pulse: 0.5, pace: () => 0, place: (index, sub) => 0.27 + (index % 2) * 0.5 + sub * 0.034, fresh: [5.8, 4.4, 3.4], fan: { subs: 6, gap: 0.014, turn: 0, bold: 5, thin: 2.6, echo: 1.8, faint: 0.9, body: 0.9 } },
    { name: "chopper", size: 1.4, tall: 1000, hits: snare, hz: 34, last: 0.09, swing: 84, pulse: 1, pace: () => 0, place: (_, sub) => 0.7 + sub * 0.021, fresh: [7.2, 5, 3.7], fan: { subs: 10, gap: 0.011, turn: 0, bold: 6.4, thin: 2.7, echo: 2.6, faint: 1.05, body: 0.9 } },
    { name: "runner", size: 0.8, tall: 500, hits: part("hat"), hz: 70, last: 0.02, swing: 16, pulse: 0.1, pace: (sec) => sec / (song.step * 9), fresh: [4.6, 3.6, 2.8], fan: { subs: 1, gap: 0, turn: 0, bold: 2.6, thin: 1, echo: 0, faint: 0, body: 0.5 } },
    { name: "washer", size: 0.88, tall: 530, hits: part("open"), hz: 50, last: 0.07, swing: 18, pulse: 0.2, pace: (sec) => sec / 1.5, fresh: [5, 4, 3.2], fan: { subs: 5, gap: 0.02, turn: 0.05, bold: 2.6, thin: 1.8, echo: 1.2, faint: 0.8, body: 0.8 } },
    { name: "dancer", size: 0.95, tall: 570, flip: -1, hits: part("lead"), hz: 40, last: 0.05, swing: 22, pulse: 0.4, pace: (sec) => sec / (song.step * 16), fresh: [5.4, 4.2, 3.2], fan: { subs: 4, gap: 0.02, turn: 0.016, bold: 3, thin: 2, echo: 1.3, faint: 0.85, body: 0.8 } },
    { name: "sheltered", size: 1.05, tall: 760, hits: part("crash"), hz: 26, last: 0.2, swing: 40, pulse: 0.4, pace: () => 0, place: (_, sub) => 2.8 + sub * 0.16, fresh: [5.6, 4.4, 3.4], fan: { subs: 7, gap: 0.03, turn: 0, bold: 3.6, thin: 2.2, echo: 1.4, faint: 0.9, body: 0.8 } },
  ];
  const HOME = plans.findIndex((plan) => plan.name === "walker");
  const FINE = plans.findIndex((plan) => plan.name === "runner");

  const print = (cast: Cast, marks: Mark[], plan: Plan, sec: number, place: number, look: Look, options: { until?: number; lift?: number; strike?: number } = {}) =>
    press(cast, { pose: poseOf(moves, plan.name, place, { lift: options.lift }), x: roll(sec) - AHEAD * SIZE * plan.size, size: plan.size, flip: plan.flip, birth: sec, look, until: options.until, strike: options.strike, marks });

  const unison: Array<{ sec: number; gap: number }> = [];
  scream.forEach((hit, index) => {
    if (hit.sec - (unison.at(-1)?.sec ?? 0) < 1 / 36) return;
    const next = scream.slice(index + 1).find((one) => one.sec - hit.sec >= 1 / 36);
    unison.push({ sec: hit.sec, gap: Math.min(0.4, (next?.sec ?? hit.sec + 0.1) - hit.sec) });
  });

  let y = 0;
  const rows: Row[] = plans.map((plan) => {
    const cast = new Cast();
    const leads = new Set<number>();
    const marks: Mark[] = [];
    const place = (sec: number, index = 0, sub = 0) => plan.place?.(index, sub) ?? plan.pace(sec) + sub * plan.fan.turn;
    const { fan } = plan;
    if (plan.name === "walker") {
      leads.add(print(cast, marks, plan, from, place(from), { bold: 7.5, thin: 3.4, body: 1, fade: 0.25 }, { until: at(0, 4) }));
      const film = tones(plan.hits.filter((hit) => hit.sec > from + 0.01 && hit.sec < at(13)));
      const loose = unravel.map((hit, index) => ({ sec: hit.sec, gap: (unravel[index + 1]?.sec ?? first[0]!.sec) - hit.sec }));
      [...film, ...loose].sort((a, b) => a.sec - b.sec).forEach(({ sec, gap }) => {
        const beat = snare.some((hit) => Math.abs(hit.sec - sec) < gap * 0.5);
        const open = smooth(0.017, 0.045, gap) * (sec > at(7) - 0.01 ? 1 : 0.2);
        const lift = 0.24 * Math.max(...settles.map((stop) => (sec < stop + song.step * 7 ? smooth(stop, stop + 0.4, sec) : 0)));
        const one = print(cast, marks, plan, sec, place(sec), { bold: beat ? 3.8 : 2.9, thin: beat ? 2.8 : 0.95 + open * 0.7, body: beat ? 0.8 : 0.25 + open * 0.4, fade: 0.08 }, { until: sec + gap, lift });
        if (beat) leads.add(one);
      });
      first.forEach((hit, index) => leads.add(print(cast, marks, plan, hit.sec, place(hit.sec), { bold: 4.6 - index * 0.4, thin: 3 - index * 0.3, body: 0.9, fade: 0.12 }, { lift: index === 5 ? 0.2 : 0 })));
    } else
      plan.hits.filter((hit) => hit.sec < at(13) || (plan.name === "chopper" && hit.sec < at(15))).forEach((hit, index) => {
        const force = 0.7 + 0.3 * hit.vel;
        for (let sub = fan.subs - 1; sub > 0; sub--) print(cast, marks, plan, hit.sec + sub * fan.gap, place(hit.sec, index, sub), { bold: fan.echo, thin: fan.faint, body: 0, fade: 0.2 }, { strike: hit.sec });
        const until = hit.sec + (index === 0 && plan.name === "chopper" ? 0.16 : fan.subs > 1 ? 0.04 : 0.07);
        leads.add(print(cast, marks, plan, hit.sec, place(hit.sec, index), { bold: fan.bold * force, thin: fan.thin * force, body: fan.body, fade: fan.subs > 1 ? 0.16 : 0.08 }, { until }));
      });
    unison.forEach(({ sec, gap }) => {
      const open = smooth(0.03, 0.12, gap);
      const one = print(cast, marks, plan, sec, plan.name === "marcher" || plan.name === "chopper" ? sec / 1.4 : place(sec), { bold: 2.8 + open * 1.4, thin: 0.95 + open * 1, body: 0.25 + open * 0.55, fade: 0.08 }, { until: sec + Math.min(gap, 0.12) });
      if (open > 0.6) leads.add(one);
    });
    second.forEach((hit, index) => leads.add(print(cast, marks, plan, hit.sec, plan.name === "marcher" || plan.name === "chopper" ? hit.sec / 1.4 : place(hit.sec), { bold: 5.6 - index * 0.5, thin: 3.3 - index * 0.34, body: 0.95, fade: 0.14, hold: 0.07 }, { lift: index === 5 ? 0.2 : 0 })));
    const wave = plan.name === "walker" ? (sec: number) => song.wave(sec) : shiver([...plan.hits.filter((hit) => hit.sec < at(13)), ...scream, ...second].sort((a, b) => a.sec - b.sec), plan);
    const line = recorded(track, wave, { drift });
    const row: Row = { ...plan, y, cast, leads, marks, poses: cast.table(gl), near: meshOf(plan.name, 5), mid: meshOf(plan.name, 3), far: meshOf(plan.name, 1), faint: meshOf(plan.name, 0), line, points: line.table(gl) };
    y += plan.tall;
    return row;
  });
  const top = y;
  const rule = ruled(10000);
  const ruledPoints = rule.table(gl);

  const parting = (hits: Hit[], now: number, px: number) => {
    const count = hits.filter((hit) => hit.sec <= now).length;
    return Array.from({ length: count }, (_, rank) => px * (1 - 0.065 * (count - 1 - rank)));
  };
  const freshOf = (row: Row, now: number) => {
    if (now >= second[0]!.sec) return parting(second, now, 5.8);
    if (now >= at(13)) return UNISON;
    if (row.name === "walker" && now >= first[0]!.sec && now < at(8)) return parting(first, now, 7);
    return row.fresh;
  };

  const spread = { digger: 0.36, painter: 0.2, parent: 0.46, marcher: 0.42, chopper: 0.12, runner: 0.6, washer: 0.26, dancer: 0.5, sheltered: 0.3 };
  const shot = (now: number, { tall }: Layout): Shot => {
    const pick = (wide: number, high: number) => (tall ? high : wide);
    if (now < at(0, 4)) return { zoom: pick(1.12, 1.3), radius: pick(2900, 1900), turn: 0.66, lean: 0.1, reach: 5, base: HOME, angles: spread, near: true };
    if (now < at(4)) return { zoom: glide(pick(0.315, 0.4), pick(0.25, 0.27), 1 - Math.exp(-(now - at(0, 4)) / 0.07)), radius: pick(2900, 1900), turn: 0.66, lean: 0.1, reach: 5, base: HOME, angles: spread };
    if (now < at(7)) return { zoom: pick(0.39, 0.56), radius: 2900, turn: 0.42, lean: 0.05, reach: 5, base: HOME + 1, angles: { ...spread, chopper: 0.1, walker: 0.28, runner: 0.3 }, near: true };
    if (now < at(8)) return { zoom: pick(1.22, 0.98), radius: 2900, turn: 0.36, lean: 0.07, reach: 5, base: HOME, angles: spread, near: true };
    if (now < at(10)) return { zoom: pick(0.3, 0.36), radius: pick(2700, 1700), turn: 0.62, lean: 0.46, reach: 2.6, base: HOME, angles: spread };
    if (now < at(12)) return { zoom: pick(0.5, 0.58), radius: 2900, turn: 0.4, lean: 0.06, reach: 5, base: FINE, angles: { ...spread, washer: 0.2, chopper: 0.1, dancer: 0.3 }, near: true };
    return { zoom: pick(0.205, 0.27), radius: pick(2900, 1900), turn: 0.62, lean: 0.12, reach: 4.4, base: HOME, angles: {} };
  };

  const draw = (now: number, layout: Layout) => {
    const { zoom, radius, turn, lean, reach, base, angles, near } = shot(now, layout);
    const low = rows[base]!.y;
    const view = drumView(layout, [roll(now), low], { zoom, radius, turn, lean, reach });
    const thick = thickness(zoom);
    const shared = { size: stage.size, now, grain: stage.grain.texture };
    const past = track.when(track.x(now) - radius * 3.3);
    const struck = latest(snare, now);
    const axe = struck ? struck.vel * Math.exp(-(now - struck.sec) / 0.085) * (now < at(13) ? 0.7 : 0.9) : 0;
    stage.begin();
    rows.forEach((row, index) => {
      if (now < at(0, 4) && index !== base) return;
      const angle = index === base ? turn : turn + ((angles[row.name] ?? turn) - turn) * (near && layout.tall ? 0.25 : 1);
      const mine = shifted(view, (angle - turn) * radius, row.y);
      const hit = latest(row.hits, now);
      const beat = Math.max(axe, now < at(13) && hit ? hit.vel * Math.exp(-(now - hit.sec) / 0.085) * row.pulse : 0);
      if (index !== base) stage.trace.draw({ ...shared, view: { ...mine, at: [(turn - angle) * radius, mine.at[1]] }, points: ruledPoints, first: 0, last: Math.ceil((radius * (1.7 - angle)) / 40), line: { width: 1.2 * thick, press: 0.3, shade: 0.7 } });
      const last = row.line.upTo(now);
      stage.trace.draw({ ...shared, view: mine, points: row.points, first: passed(row.line.births, past), last, step: zoom < 0.6 ? 2 : 1, line: { ...ridge(zoom, 1.9), swing: row.swing, press: 0.32, shade: 1 } });
      const which = framed(row.cast, now, mine, layout, { since: past, tall: SIZE * 2.2 * row.size, wide: row.size });
      const ink = { width: thick, veil: 0.88, press: 0.4 };
      const small = zoom < 0.24;
      const young = (one: number) => row.cast.births[one]! > now - 0.3;
      const lead = (one: number) => row.leads.has(one) && (!small || young(one) || row.cast.births[one]! >= at(15));
      const layers = [
        { mesh: near ? row.far : row.faint, group: which.filter((one) => !lead(one) && !young(one)) },
        { mesh: small ? row.far : row.mid, group: which.filter((one) => lead(one) && !young(one)) },
        { mesh: near ? row.near : small ? row.faint : row.far, group: which.filter((one) => !lead(one) && young(one)) },
        { mesh: near ? row.near : row.mid, group: which.filter((one) => lead(one) && young(one)) },
      ];
      for (const { mesh, group } of layers) stage.cast.draw({ ...shared, view: mine, poses: row.poses, mesh, which: group, heft: weigh(row.cast, row.marks, group, now, zoom, { flash: beat, fresh: freshOf(row, now) }), ink, light: LIGHT });
    });
    stage.finish(view, { bottom: -240, top: top + 60, soft: 34, ash: 0, gain: gainOf(zoom), needle: needle(now, layout, zoom), lamp: LAMP });
  };

  const samples = [at(0), at(2), at(5), at(7, 6), at(9), at(11), at(14), at(15, 8)];
  return { from, to, draw, warm: (layout) => samples.forEach((sec) => draw(sec, layout)) };
};
