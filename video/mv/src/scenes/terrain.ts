import { Cast } from "../../stage/src/cast.ts";
import { BODY, engraved } from "../../stage/src/figure.ts";
import { holdCup, nod, plant, reach, read, strike, type Pose } from "../../stage/src/pose.ts";
import { Trace } from "../../stage/src/trace.ts";
import { glide, mix, smooth, Track } from "../../stage/src/track.ts";
import { drumView, gainOf, heft, LAMP, LIGHT, ridge, seen, SIZE, thickness, voice, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, stamp } from "../ink.ts";
import { latest, needleOf } from "../needle.ts";
import { DIP, EASE, hushed, STRIDE } from "../question.ts";
import { merged, pulses, shutterOf, sparse, type Frame } from "../reel.ts";
import type { Hit } from "../song.ts";
import { Walker } from "../walker.ts";

const RISE = 12;
const AHEAD = 0.42;
const LIFTS = { wide: [150, 80, 252, 40], tall: [400, 160, 252, 80] };
const PRINT = 0;
const PASS = 1;
const PAST = 2;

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

const survey = ({ song, moves, stage }: Kit, tall: boolean) => {
  const { from, to, bar } = song.section("drop1a");
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const start = from - song.bar * 32;
  const around = walker.pace * song.bar * 16;
  const pitch = 760;
  const slope = pitch / around;
  const { halt, knock, asked, speed, rise } = hushed(song, { from: song.at(bar - 1), to: from, pace: walker.pace, scale: 38 });

  const lead = song.hits("lead", { from, to });
  const bass = song.hits("bass", { from, to }).filter((hit) => hit.tag === "answer" || hit.tag === "settle");
  const loosen = song.hits("loosen", { from, to });
  const settling = bass.filter((hit) => hit.tag === "settle");
  const steps = [
    ...[...lead, ...bass].map((hit) => ({ sec: hit.sec, level: height(hit.midi) })),
    ...loosen.map((hit, index) => ({ sec: hit.sec, level: -RISE * 1.5 * (index + 1) })),
    ...[43, 51].map((quiet) => ({ sec: song.at(quiet), level: 0 })),
  ].sort((a, b) => a.sec - b.sec);
  const riff = (sec: number): number => {
    const index = steps.findLastIndex((step) => step.sec <= sec);
    if (index < 0) return 0;
    const step = steps[index]!;
    const eased = mix(steps[index - 1]?.level ?? 0, step.level, smooth(0, EASE, sec - step.sec));
    const shaking = settling.findLast((hit) => hit.sec <= sec && sec < hit.sec + hit.long);
    if (!shaking) return eased;
    const since = sec - shaking.sec;
    return eased + 46 * Math.sin(since * Math.PI * 2 * 5.8) * 0.5 ** (since * 5.8);
  };
  const cliffs = LIFTS[tall ? "tall" : "wide"].map((lift, index) => ({ lift, sec: song.at(bar + index * 4) }));
  const plateau = (sec: number) => {
    const cliff = cliffs.findLast((one) => one.sec <= sec);
    return cliff ? cliff.lift * smooth(0, EASE, sec - cliff.sec) * (1 - smooth(0, EASE, sec - cliff.sec - song.bar)) : 0;
  };
  const track = new Track(start, to + 0.3, speed, (sec, x) => -slope * x + riff(sec) + plateau(sec) + rise(sec), { writings: [asked.writing] });

  const landing = song.hits("quakes", { tag: "landing", from, to })[0]!;
  const boom = (sec: number) => (sec < landing.sec || sec > landing.sec + 0.5 ? 1 : 1 + 2.4 * Math.exp(-(sec - landing.sec) * 9));
  const line = groundTrace(track, song, { wave: (sec) => (sec >= halt && sec < from ? 0 : song.wave(sec) * boom(sec)), skip: asked.lifted });
  const marks = new Trace();
  asked.dots(marks, track, slope);

  const earth = new Trace();
  const ticks = [...song.hits("hat", { from: start, to }), ...song.hits("open", { from: start, to }), ...song.hits("breaks", { from: start, to })].filter((hit) => hit.sec < halt || hit.sec >= from - 1e-3).sort((a, b) => a.sec - b.sec);
  let previous = -1;
  for (const hit of ticks) {
    if (hit.sec - previous < 0.02) continue;
    previous = hit.sec;
    const at = Math.max(hit.sec, hit.sec < from ? 0 : from + EASE);
    const [x, y] = [track.x(at), track.y(at)];
    const long = 15 + 22 * hit.vel;
    for (let step = 0; step <= 4; step++) {
      const u = step / 4;
      earth.add(x - u * long * 0.72, y - 3 - u * long, 1.15 - 0.75 * u, at + u * 0.03);
    }
    earth.lift();
  }

  const hoist = (sec: number) => Math.max(plateau(sec), plateau(track.when(track.x(sec) - AHEAD * SIZE)));
  const spot = (sec: number): [number, number] => {
    const x = track.x(sec) - AHEAD * SIZE;
    return [x, -slope * x + hoist(sec)];
  };
  const kicks = song.hits("kick", { from: start, to });
  const weight = (sec: number) => {
    const hit = latest(kicks, sec + 1e-4);
    const since = hit ? sec - hit.sec : 1;
    return hit ? 0.07 * hit.vel * (since < 0.03 ? 1 : Math.exp(-(since - 0.03) * 6)) : 0;
  };
  const risen = lead.filter((hit) => hit.midi === 74 && hit.bar % 4 === 2 && hit.step > 13).map((hit) => hit.sec);
  const raised = (sec: number) => risen.reduce((most, at) => Math.max(most, smooth(at - 0.02, at + 0.12, sec) * (1 - smooth(at + 0.4, at + 1, sec))), 0);
  const climb = (sec: number): Pose => {
    const x = track.x(sec) - AHEAD * SIZE;
    const pose = strike(moves, "walk", sec / walker.cycle + 0.1);
    const chest = read(pose, "Spine1")[1];
    plant(pose, (ahead) => riff(track.when(x + ahead * SIZE)) / SIZE - slope * ahead);
    sink(pose, weight(sec));
    holdCup(pose, { height: 1.05 + read(pose, "Spine1")[1] - chest, ripple: song.wave(sec) * 0.09 });
    return nod(pose, 0.1 + raised(sec) * 0.24);
  };

  const cast = new Cast();
  for (let sec = start; sec < halt - 0.02; sec += song.step * 6) stamp(cast, { sec, force: 0.8, pose: (at) => walker.at(at), spot, subs: 3, bold: 2.4, thin: 2, group: PAST });
  cast.expose({ pose: walker.at(halt), x: spot(halt)[0], y: spot(halt)[1], size: SIZE, birth: knock, bold: 6.4, thin: 6.4, body: 1, group: PAST });

  for (const { sec, lift } of cliffs) {
    const [x, y] = spot(sec);
    const pit = sec === from ? DIP : 0;
    [0, 0.24, 0.47, 0.68, 0.86].forEach((u, index) =>
      cast.expose({ pose: climb(sec), x, y: y - hoist(sec) + (lift + pit) * u - pit, size: SIZE, birth: sec + 0.001 + index * 0.006, until: sec + 0.1, bold: 1.1 + u * 0.9, thin: 0, fade: 0.16, body: 0, group: PRINT, strike: sec }),
    );
    cast.expose({ pose: climb(sec), x, y: y - hoist(sec) + lift, size: SIZE, birth: sec, until: sec + 0.09, bold: 4.2, thin: 2.9, fade: 0.4, body: 1, group: PRINT, strike: sec });
  }
  const snare = song.hits("snare", { from, to });
  for (const hit of snare) stamp(cast, { sec: hit.sec, force: 1, pose: climb, spot, subs: 4, bold: 3.6, thin: 2.1, body: 0.85, group: PRINT });

  const heads = cliffs.map((cliff) => cliff.sec);
  const printed = (sec: number) => [...heads, ...snare.map((hit) => hit.sec)].some((at) => Math.abs(at - sec) < 0.012);
  const film: Frame[] = [];
  for (const hit of lead) film.push({ sec: hit.sec });
  for (const hit of kicks) if (hit.sec > from && hit.vel > 0.5 && !film.some((frame) => Math.abs(frame.sec - hit.sec) < 0.02)) film.push({ sec: hit.sec });
  for (const hit of bass) for (const sec of pulses(hit.sec, hit.sec + hit.long, shutterOf(hit.midi))) film.push({ sec });
  film.sort((a, b) => a.sec - b.sec);
  const passing = merged(film.filter((frame, index) => (index === 0 || frame.sec - film[index - 1]!.sec > 0.012) && !printed(frame.sec)));
  passing.forEach((frame, index) => {
    const gap = (passing[index + 1]?.sec ?? to) - frame.sec;
    const quick = smooth(0.2, 0.06, gap);
    stamp(cast, { sec: frame.sec, force: 0.9, pose: climb, spot, subs: quick < 0.2 ? 3 : 1, gap: 0.0165, bold: 2.6, thin: 0, rest: 0, body: 0, hold: mix(0.12, 0.05, quick), fade: mix(0.13, 0.1, quick), group: PASS });
  });
  const undone = [
    ...sparse(song.hits("unravel", { tag: "unravel-1" }).map((hit) => hit.sec)).map((sec) => ({ sec, bold: 1.7 })),
    ...loosen.map((hit, index) => ({ sec: hit.sec, bold: 2.6 - index * 0.2 })),
    ...sparse(song.hits("screams", { tag: "scream-3" }).map((hit) => hit.sec)).map((sec) => ({ sec, bold: 1.8 })),
  ];
  for (const { sec, bold } of undone) if (!printed(sec)) stamp(cast, { sec, force: 0.9, pose: climb, spot, subs: 1, bold, thin: 0, rest: 0, body: 0, hold: song.bar * 1.05, fade: 0.3, group: PASS });

  const echo = new Trace();
  if (tall) {
    const scale = 31;
    const across = (px: number) => track.x(from) - 78 + px;
    const rest = (px: number): [number, number] => [across(px), -slope * across(px) + cliffs[0]!.lift + 640];
    const wide = asked.script.path.at(-1)!.x * scale;
    for (let px = -2600; px < 0; px += 40) echo.add(...rest(px), 0.5, from);
    for (const dot of asked.script.path) {
      if (dot.up) {
        echo.lift();
        continue;
      }
      const [x, y] = rest(dot.x * scale);
      echo.add(x, y + dot.y * scale, 1, from);
    }
    for (let sec = 0; sec < 0.7; sec += 0.006) {
      const [x, y] = rest(wide + 14 + sec * scale * STRIDE);
      echo.add(x, y + 29 * Math.sin(sec * Math.PI * 2 * 5.8) * 0.5 ** (sec * 5.8), mix(1, 0.5, sec / 0.7), from);
    }
    for (let px = wide + 14 + 0.7 * scale * STRIDE; px < 2600; px += 40) echo.add(...rest(px), 0.5, from);
    echo.lift();
    for (const extra of asked.script.extras) {
      for (const [px, py] of extra.points) echo.add(rest(px * scale)[0], rest(px * scale)[1] + py * scale, 1, from);
      echo.lift();
    }
    for (let px = -2600; px <= 90; px += 30) echo.add(across(px), -slope * across(px) - DIP, 0.7, from);
    echo.lift();
  }

  return {
    track,
    cast,
    line,
    marks,
    earth,
    echo,
    radius: around / (Math.PI * 2),
    top: -slope * track.xs[0]!,
    end: -slope * track.x(to),
    asked,
    knock,
    poses: cast.table(gl),
    points: line.table(gl),
    dots: marks.table(gl),
    hatch: earth.table(gl),
    echoes: echo.table(gl),
  };
};

export const terrain = (kit: Kit): Scene => {
  const { song, stage } = kit;
  const { from, to, bar } = song.section("drop1a");
  const needle = needleOf(song);
  const near = engraved(6, { prop: "cup" });
  const macro = engraved(7, { prop: "cup", fine: 3 });
  const far = engraved(2, { prop: "cup" });
  const strikes: Hit[] = song.hits("screams", { tag: "scream-3" });
  const lands = new Map<boolean, ReturnType<typeof survey>>();
  const landFor = (tall: boolean) => {
    const known = lands.get(tall);
    if (known) return known;
    const made = survey(kit, tall);
    lands.set(tall, made);
    return made;
  };

  const shot = (now: number, layout: Layout) => {
    const pick = (wide: number, tall: number) => (layout.tall ? tall : wide);
    if (now < song.at(bar + 1, layout.tall ? 4 : 0)) return { zoom: pick(1, 1.05), turn: 0.36, lean: 0.07 };
    if (now < song.at(bar + 2)) return { zoom: pick(2.5, 2.6), turn: 0.26, lean: 0.04 };
    if (now < song.at(bar + 4)) return { zoom: pick(0.7, 0.72), turn: 0.5, lean: 0.1 };
    if (now < song.at(bar + 6)) return { zoom: pick(2.5, 2.6), turn: 0.26, lean: 0.04 };
    if (now < song.at(bar + 8)) return { zoom: pick(0.94, 1.12), turn: 0.42, lean: 0.09 };
    if (now < song.at(bar + 12)) return { zoom: pick(0.52, 0.5), turn: 0.66, lean: 0.13 };
    const close = pick(4.6, 5.2);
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
    warm: (layout) => void landFor(layout.tall),
    draw: (now, layout) => {
      const land = landFor(layout.tall);
      const { track, cast, line, earth, marks, echo } = land;
      const { zoom, turn, lean } = shot(now, layout);
      const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius: land.radius, turn, lean });
      const thick = thickness(zoom);
      const shared = { view, size: stage.size, now, grain: stage.grain.texture };
      const mesh = zoom > 1.8 ? macro : zoom > 0.6 ? near : far;
      const first = now < song.at(bar + (layout.tall ? 2 : 4));
      const rough = { swing: 27, press: 0.26, shade: 1 };
      const step = zoom < 0.8 ? 3 : 1;
      const soft = 30 / Math.max(1, zoom);
      const drawn = line.upTo(now);
      const [spoken, struck] = [line.upTo(land.asked.from), line.upTo(from)];
      const oldest = first ? (layout.tall ? struck : line.upTo(land.knock)) : Math.max(0, drawn - 52000);
      stage.begin();
      stage.trace.draw({ ...shared, points: land.hatch, first: earth.upTo(first ? from - 0.01 : 0), last: earth.upTo(now), line: { width: 1.7 * thick, press: 0.45, shade: 1 }, tapered: true, seed: 4.7 });
      const spoke = { width: first ? voice(zoom).width : 3.2 * thick, press: 0.25, shade: 1 };
      if (first && layout.tall) stage.trace.draw({ ...shared, points: land.echoes, first: 0, last: echo.count, line: spoke, tapered: true, seed: 3.1 });
      else {
        stage.trace.draw({ ...shared, points: land.points, first: oldest, last: spoken, step, line: { ...ridge(zoom, 2.3, 6, 5), ...rough }, soft });
        stage.trace.draw({ ...shared, points: land.points, first: spoken, last: struck, line: { ...spoke, swing: 0 }, soft });
        stage.trace.draw({ ...shared, points: land.dots, first: 0, last: marks.count, line: spoke, tapered: true, seed: 3.1 });
      }
      stage.trace.draw({ ...shared, points: land.points, first: Math.max(oldest, struck), last: drawn, step, line: { ...ridge(zoom, 2.3, 6, 5), ...rough }, soft });
      const which = seen(cast, now, view, layout, { since: first ? land.knock - 1e-3 : undefined, wide: 1 });
      const weights = heft(cast, which, now, zoom).map((value, index) => (cast.groups[which[index]!] === PAST ? 1 : value));
      stage.cast.draw({ ...shared, poses: land.poses, mesh, which, heft: weights, ink: { width: thick, veil: 0.9, press: 0.4 }, light: LIGHT });
      stage.finish(view, { bottom: land.end - 420, top: land.top + 760, soft: 34, ash: 0, gain: gainOf(zoom), needle: needle(now, layout, zoom), lamp: LAMP });
    },
  };
};
