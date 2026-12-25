import { Cast } from "../../stage/src/cast.ts";
import { engraved } from "../../stage/src/figure.ts";
import { cup, holdCup, POSE, put, reach, read, strike, type Pose } from "../../stage/src/pose.ts";
import { Trace } from "../../stage/src/trace.ts";
import { mix, smooth, Track } from "../../stage/src/track.ts";
import { drumView, gainOf, LAMP, LIGHT, seen, SIZE, thickness, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, stamp } from "../ink.ts";
import { needleOf } from "../needle.ts";
import { question } from "../question.ts";
import { Walker } from "../walker.ts";
import { blended, breathed, cupMesh, eased, facing, floored, handOnBelly, leaning, moved, route, standing } from "./resting.ts";

const RADIUS = 1400;
const AROUND = RADIUS * Math.PI * 2;
const SWING = 62;
const NIGHT = 440;
const SEAT = 155;
const CUP = 38;

export const rest = ({ song, moves, stage }: Kit): Scene => {
  const { from, to, bar } = song.section("break");
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const hearts = song.hits("quakes", { from, to, tag: "heart" });
  const keys = song.hits("keys", { from, to });
  const violins = song.hits("violins", { from, to });
  const ask = song.hits("ask", { from, to });
  const down = song.hits("needle", { from, to, tag: "ask" })[0]!.sec;
  const needle = needleOf(song, hearts);
  const at = (offset: number, step = 0) => song.at(bar + offset, step);

  const blocks = [
    { from, drop: 0, tick: 13 },
    { from: at(4), drop: 345, tick: 8 },
    { from: at(12), drop: 410, tick: 7 },
    { from: at(16), drop: 370, tick: 4 },
    { from: at(20), drop: 660, tick: 0 },
    { from: at(22), drop: 215, tick: 0 },
  ];
  const last = blocks.length - 1;
  const blockOf = (sec: number) => Math.max(0, blocks.findLastIndex((block) => sec >= block.from - 1e-4));
  const beating = blocks.map((block, index) => hearts.filter((hit) => hit.sec >= block.from - 1e-3 && hit.sec < (blocks[index + 1]?.from ?? to) - 1e-3));
  const drive = (since: number) => 24 * since + 30 * Math.max(0, since - 1.1) ** 1.5;
  const run = (index: number, sec: number) => {
    const block = blocks[index]!;
    if (index === 4) return drive(sec - block.from);
    return beating[index]!.reduce((sum, hit) => sum + (sec <= hit.sec ? 0 : block.tick * hit.vel * (1 - (1 - Math.min(1, (sec - hit.sec) / 0.46)) ** 1.7)), 0);
  };

  const asked = question({ from: ask[0]!.sec, to: ask[3]!.sec + song.step * 1.6, words: [ask[1]!.sec, ask[2]!.sec], scale: 90 });
  const wide = asked.writing.path.at(-1)!.x * asked.writing.scale;
  const starts = [0];
  const levels = [0];
  for (let index = 1; index <= last; index++) {
    starts.push(starts[index - 1]! + run(index - 1, blocks[index]!.from) + AROUND - (index === last ? wide + 60 : 0));
    levels.push(levels[index - 1]! - blocks[index]!.drop);
  }
  const settled = (sec: number) => asked.settle(sec - down + asked.to);
  const paper = new Track(blocks[last]!.from, to + 0.3, (sec) => (sec < down ? 0 : 220), (sec) => levels[last]! + settled(sec), { start: starts[last]!, writings: [asked.writing] });

  const spot = (sec: number): [number, number] => {
    const index = blockOf(sec);
    if (index === last) return [paper.x(sec), paper.y(sec)];
    return [starts[index]! + (sec < from ? (sec - from) * walker.pace : run(index, sec)), levels[index]!];
  };

  const line = new Trace();
  for (let sec = from - 6 * song.bar; sec < blocks[last]!.from; sec += 1 / 960) {
    const here = blockOf(sec);
    const next = blockOf(sec + 1 / 960);
    line.add(...spot(sec), song.wave(sec), sec);
    if (next === here) continue;
    const [x, y] = spot(sec);
    for (let step = 1; step < 200; step++) {
      const u = step / 200;
      line.add(x + (starts[next]! - x) * u, mix(y, levels[next]!, smooth(0.42, 0.6, u)), 0.012 * Math.sin(step * 2.3) + 0.01 * Math.sin(step * 5.1), blocks[next]!.from - 1e-4);
    }
  }
  const words = groundTrace(paper, song, { from: blocks[last]!.from, wave: () => 0, blips: false, skip: (sec) => asked.lifted(sec) || (sec > asked.to && sec < down) });
  const marks = new Trace();
  asked.dots(marks, paper);

  const phrase = [...keys.filter((hit) => hit.midi === 74 && (hit.bar - bar) % 4 === 3), ...violins.filter((hit) => hit.midi === 86)].map((hit) => hit.sec);
  const raised = (sec: number) => phrase.reduce((most, one) => Math.max(most, smooth(one - 0.02, one + 0.14, sec) * (1 - smooth(one + 0.5, one + 1.3, sec))), 0);

  const sitting = route([
    [at(4), 0.35], [at(4, 6), 0.75], [at(4, 12), 0.95], [at(5, 2), 1.1], [at(5, 8), 1.3], [at(5, 12), 1.6],
    [at(6), 6.3], [at(6, 6), 6.65], [at(6, 12), 6.85], [at(7, 2), 7.05], [at(7, 8), 7.3], [at(7, 12), 7.7],
    [at(8), 9.2], [at(8, 6), 9.5], [at(8, 12), 9.7], [at(9, 2), 9.95], [at(9, 8), 10.2], [at(9, 12), 10.6],
    [at(10), 12.9], [at(10, 6), 13.25], [at(10, 12), 13.45], [at(11, 2), 13.62], [at(11, 8), 15.75], [at(11, 12), 16.4], [at(12), 17],
  ]);
  const lying = route([[at(12), 2.74], [at(12, 12), 2.98], [at(13, 8), 3.36], [at(14), 3.8], [at(14, 8), 4.1], [at(15, 4), 5], [at(16), 5.9]]);
  const rising = route([[at(20), 8.9], [at(20, 4), 9.55], [at(20, 8), 10.24], [at(20, 12), 10.72], [at(21), 11.25], [at(21, 4), 12], [at(21, 8), 12.6], [at(21, 12), 13.2], [at(22), 13.6]]);
  const upright = eased([[at(21, 4), 0], [at(21, 11), 1]]);
  const breath = (sec: number) => (0.5 - 0.5 * Math.cos(((sec - at(16)) / (song.bar * 2)) * Math.PI * 2)) * (sec < at(18) ? 0.055 : 0.075);
  const flat = 1.76;

  const asleep = (clip: number, rise: number, lift: number): Pose => {
    const pose = floored(strike(moves, "nap", clip));
    const calm = smooth(3.5, 4.1, clip) * (1 - smooth(9.5, 10.1, clip));
    return facing(breathed(pose, rise), mix(leaning(pose), flat, calm) - lift * 0.24, 0.112);
  };

  const figure = (sec: number): Pose => {
    const index = blockOf(sec);
    if (index === 0) {
      const beat = Math.round((sec - from) / song.bar);
      const since = sec - at(beat);
      if (beat <= 0) return facing(holdCup(standing(moves, since), { ripple: 0 }), -0.12);
      if (beat === 1) {
        const pose = floored(strike(moves, "nap", 1.42 + since * 0.6));
        const hand = read(pose, "RightHand");
        reach(pose, "RightArm", "RightForeArm", "RightHand", [-0.36, 0.13, hand[2]], [-0.4, 0.5, 0.4]);
        const wrist = read(pose, "RightHand");
        put(pose, "RightHandIndex1End", [wrist[0] - 0.05, wrist[1] - 0.05, wrist[2]]);
        return facing(pose, -0.42);
      }
      if (beat === 2) return facing(floored(strike(moves, "nap", 2.68 + since * 0.5)), -0.34);
      return facing(floored(strike(moves, "floor", 0.1 + since * 0.3)), -0.3);
    }
    if (index === 1) {
      const pose = floored(strike(moves, "floor", sitting(sec)));
      return facing(pose, Math.max(-0.34, Math.min(-0.16, leaning(pose))) + raised(sec) * 0.36);
    }
    if (index === 2) return asleep(lying(sec), 0, raised(sec) * 0.7);
    if (index === 3) return handOnBelly(asleep(6.3, breath(sec), raised(sec)), breath(sec));
    const clip = rising(sec);
    const pose = asleep(clip, 0, 0);
    if (clip < 11) return pose;
    const up = upright(sec);
    return facing(blended(pose, moved(standing(moves), -0.06), up), -0.26 + 0.12 * up + raised(sec) * 0.3);
  };
  const seats = [-139, -142, -160, -181];
  const origin = (sec: number): [number, number] => {
    const index = blockOf(sec);
    if (index > 0) return [starts[index]! - (index === 1 ? SEAT : NIGHT) + (index === 4 ? 120 * smooth(at(20, 6), at(21, 10), sec) : 0), levels[index]!];
    const beat = Math.max(0, Math.round((sec - from) / song.bar));
    return [starts[0]! + seats[beat]! + (beat ? 1 : -1) * read(figure(at(beat)), "Pelvis")[0] * SIZE, 0];
  };

  const cast = new Cast();
  const silk = new Cast();
  for (const hit of song.hits("loosen", { from: from - song.bar - 0.01, to: from })) {
    const x = starts[0]! + (hit.sec - from) * walker.pace - 0.42 * SIZE;
    cast.expose({ pose: walker.at(hit.sec), x, y: 0, size: SIZE, birth: hit.sec, until: from, bold: 0.7 + hit.vel * 1.3, thin: 0.3, body: 0, fade: 1.8 });
  }
  const beats = [...hearts.map((hit) => ({ ...hit, heart: true })), ...keys.map((hit) => ({ ...hit, heart: false }))]
    .filter((hit) => hit.sec < blocks[last]!.from - 1e-3)
    .sort((a, b) => a.sec - b.sec || Number(b.heart) - Number(a.heart))
    .filter((hit, index, all) => !index || hit.sec - all[index - 1]!.sec > 0.03);
  for (const hit of beats) {
    const index = blockOf(hit.sec);
    const stop = hit.sec < from + 0.5;
    const near = index === 3 ? 0.72 : 1;
    stamp(cast, {
      sec: hit.sec,
      force: hit.vel,
      pose: figure,
      spot: origin,
      flip: stop ? 1 : -1,
      subs: index === 3 || stop ? 1 : 3,
      gap: 0.03,
      bold: (stop ? 6.2 : hit.heart ? 3.1 * (0.55 + hit.vel * 0.45) : 2.4) * near,
      thin: (hit.heart ? 0.95 : 0.6) * near,
      hold: stop ? 0.5 : 0.03,
      fade: 0.9,
      body: 0,
      shade: 0.9,
      group: index,
    });
  }
  for (const hit of violins) {
    const index = blockOf(hit.sec);
    const until = Math.min(hit.sec + hit.long + 0.03, blocks[index + 1]!.from - 0.01);
    const times: number[] = [];
    if (index === 3) {
      const count = 34;
      for (let level = 0; level <= count * 2; level++) times.push(hit.sec + (Math.acos(1 - 2 * (level > count ? 2 - level / count : level / count)) / Math.PI) * song.bar * (level > count ? -1 : 1) + (level > count ? song.bar * 2 : 0));
    } else for (let sec = hit.sec; sec < until; sec += 1 / 48) times.push(sec);
    for (const sec of times.filter((one) => one < until)) {
      const [x, y] = origin(sec);
      silk.expose({ pose: figure(sec), x, y, size: SIZE, flip: -1, birth: sec, until: sec + 0.02, bold: index === 3 ? 1 : 1.5, thin: index === 3 ? 0.3 : 0.36, fade: 0.06, body: 0, shade: 0.8, group: index });
    }
  }
  const page = new Cast();
  const kept: Array<Array<[number, number]>> = [
    [[0, 0], [1, 0], [3, 0]],
    [[4, 0], [6, 12], [8, 8], [11, 12]],
    [[12, 0], [12, 12], [13, 8], [13, 12], [14, 8]],
    [[17, 0]],
    [[20, 0], [20, 12], [21, 0], [21, 6], [21, 12]],
  ];
  for (const hit of song.hits("loosen", { from: from - song.bar - 0.01, to: from })) page.expose({ pose: walker.at(hit.sec), x: starts[0]! + (hit.sec - from) * walker.pace - 0.42 * SIZE, y: 0, size: SIZE, birth: hit.sec, until: to, bold: 0.8 + hit.vel * 0.9, body: 0.2, group: 0 });
  for (const [group, moments] of kept.entries())
    moments.forEach(([offset, step], index) => {
      const sec = at(offset, step);
      const [x, y] = origin(sec);
      const newest = index === moments.length - 1;
      page.expose({ pose: figure(sec), x, y, size: SIZE, flip: group + index ? -1 : 1, birth: sec, until: to, bold: newest ? 2.4 : 1.5, body: newest ? 1 : 0.2, group });
    });

  const pots = new Cast();
  const ripples = [...hearts.map((hit) => ({ sec: hit.sec, force: 0.4 * hit.vel })), ...song.hits("sung", { from, to }).map((hit) => ({ sec: hit.sec, force: 0.2 }))].sort((a, b) => a.sec - b.sec).filter((hit) => hit.sec > at(1) - 0.01);
  ripples.forEach((hit, order) => {
    const index = Math.min(4, blockOf(hit.sec));
    const until = Math.min(hit.sec + 0.75, ripples[order + 1]?.sec ?? to);
    const before = ripples[order - 1];
    for (let sec = hit.sec; sec < until - 0.01; sec += 1 / 30) {
      const swing = (one: { sec: number; force: number }) => one.force * Math.cos((sec - one.sec) * Math.PI * 2 * 5.8) * 0.5 ** ((sec - one.sec) * 5.8);
      const pose = new Float32Array(POSE);
      cup(pose, [0, 0, 0], swing(hit) + (before ? swing(before) : 0));
      pots.expose({ pose, x: starts[index]! - CUP, y: levels[index]!, size: SIZE, birth: sec, until: to, bold: 2.3 - index * 0.06, body: 1, group: index });
    }
  });

  const mesh = engraved(7, { fine: 2 });
  const plain = engraved(4);
  const contour = engraved(0);
  const saucer = cupMesh();
  const poses = cast.table(gl);
  const written = page.table(gl);
  const threads = silk.table(gl);
  const cups = pots.table(gl);
  const points = line.table(gl);
  const text = words.table(gl);
  const dots = marks.table(gl);

  const shots = [
    { from, zoom: [1, 1.2], turn: 0.42, lean: 0.07 },
    { from: at(4), zoom: [2.45, 1.4], turn: 0.3, lean: 0.04 },
    { from: at(12), zoom: [1.8, 1.08], turn: 0.32, lean: 0.05 },
    { from: at(16), zoom: [3.2, 1.7], turn: 0.28, lean: 0.03 },
    { from: at(18), zoom: [5, 3.2], turn: 0.24, lean: 0.03 },
    { from: at(20), zoom: [1.15, 1.2], turn: 0.42, lean: 0.07 },
    { from: at(22), zoom: [0.45, 0.43], turn: 0.6, lean: 0.11 },
  ];

  return {
    from,
    to,
    draw: (now, layout: Layout) => {
      const index = blockOf(now);
      const shot = shots.findLast((one) => now >= one.from - 1e-4)!;
      const zoom = shot.zoom[layout.tall ? 1 : 0]!;
      const view = drumView(layout, spot(now), { zoom, radius: RADIUS, turn: shot.turn, lean: shot.lean });
      const thick = thickness(zoom);
      const shared = { view, size: stage.size, now, grain: stage.grain.texture };
      const ink = { width: thick, veil: 0.9, press: 0.36 };
      stage.begin();
      stage.trace.draw({ ...shared, points, first: 0, last: line.upTo(now), line: { width: 1.5 * thick, swing: SWING, press: 0.3, shade: 1 }, soft: 1.2, liveSince: now - 0.02 });
      if (index === last) {
        stage.trace.draw({ ...shared, points: dots, first: 0, last: marks.count, line: { width: 2.6 * thick, press: 0.25, shade: 1 }, tapered: true, seed: 3.1 });
        stage.trace.draw({ ...shared, points: text, first: 0, last: words.upTo(now), line: { width: 1.9 * thick, press: 0.3, shade: 1 } });
      }
      const threaded = seen(silk, now, view, layout);
      stage.cast.draw({ ...shared, poses: threads, mesh: contour, which: index === last ? threaded.filter((one) => one % 4 === 0) : threaded, ink, light: LIGHT });
      if (index === last) stage.cast.draw({ ...shared, poses: written, mesh: plain, which: seen(page, now, view, layout), ink, light: LIGHT });
      else stage.cast.draw({ ...shared, poses, mesh: index === 0 ? plain : mesh, which: seen(cast, now, view, layout, { since: index ? from + 0.5 : -1 }), ink, light: LIGHT });
      const newest = blocks.map((_, group) => pots.births.findLastIndex((birth, one) => birth <= now && pots.groups[one] === group)).filter((one) => one >= 0);
      stage.cast.draw({ ...shared, poses: cups, mesh: saucer, which: newest, ink, light: LIGHT });
      stage.finish(view, { bottom: levels[last]! - (layout.tall ? 690 : 360), top: 1100, soft: 34, ash: 0, gain: gainOf(zoom), needle: needle(now, layout, zoom, { lift: index === last && now > asked.to && now < down ? 1 : 0 }), lamp: LAMP });
    },
  };
};
