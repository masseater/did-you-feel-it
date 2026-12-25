import { Cast } from "../../stage/src/cast.ts";
import { engraved } from "../../stage/src/figure.ts";
import { holdCup, nod, put, read, reach, sip, strike, type Pose } from "../../stage/src/pose.ts";
import { Prints, type Sole } from "../../stage/src/prints.ts";
import { Trace } from "../../stage/src/trace.ts";
import { mix, smooth, Track } from "../../stage/src/track.ts";
import { drumView, LAMP, LIGHT, seen, SIZE, thickness, voice, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, scribble, stamp } from "../ink.ts";
import { needleOf } from "../needle.ts";
import { STRIDE } from "../question.ts";
import { posed, strideOf } from "../../stage/src/people.ts";
import { merged, pulses, reel, shutterOf, sparse, type Frame } from "../reel.ts";
import { Walker } from "../walker.ts";

type Shot = { from: number; draw: (now: number, layout: Layout) => void };

const QUICK = 672;
const SHOE = 0.29 * SIZE;
const SMALL = 0.185 * SIZE;
const YARD = 142;
const RISE = 11;

export const ash = ({ song, moves, stage }: Kit): Scene => {
  const { bar, to } = song.section("drop2a");
  const from = song.at(bar, 4);
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const needle = needleOf(song);

  const kicks = song.hits("kick", { from, to });
  const snare = song.hits("snare", { from, to });
  const lead = song.hits("lead", { from, to });
  const bass = song.hits("bass", { from, to }).filter((hit) => hit.tag !== "touch");
  const ravel = song.hits("ravel", { from, to });
  const loosen = song.hits("loosen", { from, to });
  const settling = bass.filter((hit) => hit.tag === "settle");
  const risen = lead.filter((hit) => hit.midi === 74 && hit.step > 11).map((hit) => hit.sec);
  const raised = (sec: number) => risen.reduce((most, at) => Math.max(most, smooth(at - 0.02, at + 0.12, sec) * (1 - smooth(at + 0.4, at + 1, sec))), 0);
  const wobble = (sec: number) => {
    const hit = settling.findLast((one) => one.sec <= sec);
    if (!hit || sec - hit.sec > 0.9) return 0;
    const since = sec - hit.sec;
    return 46 * Math.sin(since * Math.PI * 2 * 5.8) * 0.5 ** (since * 5.8);
  };

  const slow = [[bar - 40, bar + 2], [bar + 8, bar + 12]].map(([a, b]) => [song.at(a!), song.at(b!)] as const);
  const speed = (sec: number) => (slow.some(([a, b]) => sec >= a && sec < b) ? walker.pace : QUICK);
  const around = 10000;
  const radius = around / (Math.PI * 2);
  const pitch = 860;
  const slope = pitch / around;
  const start = song.at(bar - 34);
  const track = new Track(start, to + 0.3, speed, (sec, x) => -slope * x + (sec < from ? 0 : wobble(sec)));
  const burst = (sec: number) => 1 - smooth(from + 0.1, from + 0.8, sec);
  const blast = song.at(bar);
  const script = scribble("Did you feel", 11);
  const long = script.path.at(-1)!.x;
  const pause = blast - song.hits("question", { from: song.at(bar - 1), to: blast })[3]!.sec;
  const said = (trace: Trace, scale: number, x: number, lift: number, flat: number) => {
    const place = (px: number, py = 0): [number, number] => [x + px, -slope * (x + px) + lift + py];
    for (let px = -flat; px < 0; px += 30) trace.add(...place(px), 0.5, -1e6);
    for (const dot of script.path) {
      if (dot.up) trace.lift();
      else trace.add(...place(dot.x * scale, dot.y * scale), 1, -1e6);
    }
    const run = pause * STRIDE * scale;
    for (let step = 0; step <= 60; step++) {
      const since = (pause * step) / 60;
      trace.add(...place(long * scale + (run * step) / 60, 0.93 * scale * Math.sin(since * Math.PI * 2 * 5.8) * 0.5 ** (since * 5.8)), 1 - 0.4 * (step / 60), -1e6);
    }
    for (let px = long * scale + run; px < long * scale + run + flat; px += 30) trace.add(...place(px), 0.5, -1e6);
    trace.lift();
    for (const extra of script.extras) {
      for (const [px, py] of extra.points) trace.add(...place(px * scale, py * scale), 1, -1e6);
      trace.lift();
    }
  };
  const WORDS = 32;
  const wide = (long + pause * STRIDE) * WORDS;
  const asked = new Trace();
  said(asked, WORDS, track.x(blast) - wide, 0, 0);
  const scar = new Trace();
  for (let step = 0; step <= 26; step++) {
    const s = 1 - (step / 26) * 1.5;
    const x = track.x(blast) - wide - 64 + Math.sin(s * 3) - s * s * 12;
    scar.add(x, -slope * x + s * 307, 0.55 + 0.6 * (1 - Math.abs(s) ** 1.6) + 0.25 * s, -1e6);
  }
  const above = new Trace();
  said(above, 24.4, track.x(from) + 190 - long * 24.4, 640, 2600);
  for (let px = -2600; px <= 0; px += 50) above.add(track.x(blast) + px, -slope * (track.x(blast) + px), 0.5, -1e6);
  above.lift();
  const unsaid = track.when(track.x(blast) - wide);
  const line = groundTrace(track, song, {
    wave: (sec) => {
      const quiet = song.wave(sec) * (speed(sec) === QUICK ? 0.45 : 0.85);
      return sec > from + 1 || sec < blast ? quiet : song.tremor(sec) * 5.2 * burst(sec) + quiet * (1 - burst(sec));
    },
    skip: (sec) => sec > unsaid && sec < blast,
  });

  const spot = (sec: number): [number, number] => {
    const x = track.x(sec) - 0.42 * SIZE;
    return [x, -slope * x];
  };
  const stroll = (sec: number): Pose => walker.at(sec, { head: 0.1 + raised(sec) * 0.24 });

  const film = (since: number, until: number): Frame[] => {
    const inside = (sec: number) => sec >= since - 1e-3 && sec < until - 1e-3;
    const frames: Frame[] = [];
    for (const hit of [...lead, ...kicks, ...ravel]) if (inside(hit.sec)) frames.push({ sec: hit.sec });
    for (const hit of bass) if (inside(hit.sec)) for (const sec of pulses(hit.sec, hit.sec + hit.long, shutterOf(hit.midi))) frames.push({ sec });
    frames.sort((a, b) => a.sec - b.sec);
    return merged(
      frames.filter((frame, index) => index === 0 || frame.sec - frames[index - 1]!.sec > 0.012),
      snare.filter((hit) => inside(hit.sec)),
    );
  };

  const prints = new Prints();
  const lane = (sec: number, side: number, off: number): [number, number] => {
    const x = track.x(sec) - off;
    return [x, -slope * x + side];
  };
  const steps = (kind: Sole, sec: number, y: number, long: number, options: { side?: 1 | -1; weight?: number; turn?: number; grains?: number; back?: number } = {}) => {
    const { side = 1, weight = 1, turn = 0, grains = 0, back = 0 } = options;
    const [x, up] = lane(sec, y, long * 0.5 + 9 + back);
    prints.press(kind, { sec, x, y: up, long, side, weight, turn, grains });
  };

  const paths = (since: number, until: number) => {
    const inside = (hit: { sec: number }) => hit.sec >= since - 1e-3 && hit.sec < until - 1e-3;
    kicks.filter(inside).forEach((hit) => {
      const beat = Math.round(hit.step / 4);
      const side = beat % 2 ? 1 : -1;
      const loud = beat % 2 === 1;
      steps("shoe", hit.sec, side * -27, SHOE, { side, weight: loud ? 1.3 : 1, turn: side * -0.1, grains: loud ? 9 : 5 });
    });
    lead.filter(inside).forEach((hit, index) => {
      const y = YARD + (hit.midi - 71) * RISE;
      const count = index % 6;
      if (count === 1 || count === 3) for (const side of [1, -1] as const) steps("small", hit.sec, y - side * 17, SMALL, { side, turn: side * -0.06, grains: 3 });
      else steps("small", hit.sec, y + (count % 4 ? -4 : 4), SMALL, { side: count % 4 ? 1 : -1, weight: 1.15, grains: 3 });
    });
    const last = (sec: number) => {
      const hit = lead.findLast((one) => one.sec < sec);
      return hit ? (hit.midi - 71) * RISE : 0;
    };
    for (const slide of settling.filter(inside)) {
      const run = ravel.filter((hit) => hit.sec < slide.sec && hit.sec > slide.sec - song.bar);
      const down = (slide.midi - 35) * RISE;
      run.forEach((hit, index) => {
        const u = (hit.sec - run[0]!.sec) / (slide.sec - run[0]!.sec);
        const side = index % 2 ? 1 : -1;
        steps("small", hit.sec, YARD + mix(last(hit.sec), down, smooth(0, 1, u)) - side * 13, SMALL * (1 - u * 0.12), { side, weight: 0.8 + hit.vel * 0.3, grains: 2 });
      });
      const rate = 120;
      const total = Math.floor(slide.long * rate);
      for (let index = 0; index < total; index++) {
        const at = (part: number) => slide.sec + (index + part) / rate;
        for (const side of [1, -1])
          for (const [off, width] of [[-9, 1.5], [-3.4, 2.6], [2.6, 2.4], [8.6, 1.6]] as const) {
            const fade = 1 - 0.45 * (index / total);
            prints.line([0, 0.5, 1.02].map((part) => {
              const [x, y] = lane(at(part), YARD + down + side * 14 + off + wobble(at(part)) * 0.75, 26);
              return [x, y, width * fade];
            }), at(0));
          }
      }
      for (const sec of pulses(slide.sec, slide.sec + slide.long, shutterOf(slide.midi) * 2))
        for (const side of [1, -1]) {
          const [x, y] = lane(sec, YARD + down + side * 14 + wobble(sec) * 0.75, 26);
          prints.line([[x - 1, y - 7, 1.1], [x + 1.4, y, 1.8], [x - 1, y + 7, 1.1]], sec);
        }
      for (const side of [1, -1] as const) steps("small", slide.sec + slide.long, YARD + down - side * 14, SMALL, { side, weight: 1.35, turn: side * -0.12, grains: 7 });
    }
    bass.filter((hit) => hit.tag === "risen" && inside(hit)).forEach((hit) => {
      const y = YARD + (hit.midi - 35) * RISE;
      for (const side of [1, -1] as const) steps("small", hit.sec, y - side * 17, SMALL, { side, weight: 1.2, turn: side * -0.08, grains: 5 });
    });
    sparse(song.hits("unravel", { tag: "unravel-3" }).filter(inside).map((hit) => hit.sec), 60).forEach((sec, index) => {
      const side = index % 2 ? 1 : -1;
      steps("small", sec, YARD - side * 14, SMALL, { side, weight: 0.85 });
    });
    loosen.filter(inside).forEach((hit, index) => {
      const side = index % 2 ? 1 : -1;
      steps("small", hit.sec, YARD - side * 14 - index * 5, SMALL, { side, weight: 1.25 - index * 0.13, grains: 6 - index });
    });
    song.hits("shuffle", { from: since, to: until }).forEach((hit, index) => {
      const side = index % 2 ? 1 : -1;
      steps("paw", hit.sec, -92 - side * 13, 30 * (0.8 + hit.vel * 0.42), { weight: 0.95, turn: side * 0.1, back: index % 4 < 2 ? 0 : 7 });
    });
    song.hits("hat", { from: since, to: until }).forEach((hit, index) => {
      const side = index % 2 ? 1 : -1;
      const y = 292 + 26 * Math.sin(hit.sec * 1.7) + 12 * Math.sin(hit.sec * 4.3);
      steps("bird", hit.sec, y - side * 6, 17 * (0.8 + hit.vel * 0.4), { side, turn: side * -0.2 + 0.25 * Math.cos(hit.sec * 1.7) });
    });
    song.hits("open", { from: since, to: until }).forEach((hit) => {
      for (const side of [1, -1] as const) steps("bird", hit.sec, 236 - side * 11 + 10 * Math.sin(hit.sec * 2.3), 32, { side, turn: side * -0.16, weight: 1.1 });
    });
  };
  paths(song.at(bar + 2), song.at(bar + 8));
  paths(song.at(bar + 12), to);

  const trail = (secs: number[], { long, off, y, heading, pace, wide }: { long: number; off: number; y: number; heading: number; pace: number; wide: number }) => {
    const first = track.x(secs[0]!) - off;
    let far = 0;
    secs.forEach((sec, index) => {
      far += index ? Math.max(long * 0.34, (sec - secs[index - 1]!) * pace) : 0;
      const side = index % 2 ? 1 : -1;
      const lateral = -side * wide * 0.5;
      const x = first + Math.cos(heading) * far - Math.sin(heading) * lateral;
      prints.press("blot", { sec, x, y: y - slope * x + Math.sin(heading) * far + Math.cos(heading) * lateral, long, side, turn: heading });
    });
  };
  let dice = 3;
  const roll = () => (dice = (dice * 16807) % 2147483647) / 2147483647;
  const gather = [...song.hits("kick", { from: song.at(bar + 12), to: song.at(bar + 14) }), ...song.hits("screams", { tag: "scream-6" })].map((hit) => hit.sec);
  const crowd = sparse(gather, 60);
  for (let index = 0; index < 340; index++) {
    const back = roll() < 0.42;
    trail(crowd.slice(Math.floor((index / 340) ** 0.62 * 19)), {
      long: (0.17 + roll() * 0.13) * SIZE,
      off: -3000 + roll() * 6600,
      y: -1400 + 4700 * roll(),
      heading: (back ? Math.PI : 0) + (roll() - 0.5) * 0.9,
      pace: 240 + roll() * 260,
      wide: (0.16 + roll() * 0.08) * SIZE,
    });
  }

  const flat = { Right: [3 / 24, 12.5 / 24], Left: [15 / 24, 24.5 / 24] } as const;
  for (const [since, until] of [[from, song.at(bar + 2)], [song.at(bar + 8), song.at(bar + 12)]] as const)
    for (const side of ["Right", "Left"] as const)
      for (let turn = Math.floor(since / walker.cycle) - 1; turn * walker.cycle < until + walker.cycle; turn++) {
        const lands = (turn + flat[side][0] - 0.1) * walker.cycle;
        const leaves = (turn + flat[side][1] - 0.1) * walker.cycle;
        const kick = kicks.find((hit) => hit.sec >= lands - 0.03 && hit.sec < leaves);
        const sec = Math.max(lands, kick?.sec ?? (lands + leaves) / 2);
        if (sec < since - 1e-3 || sec >= until) continue;
        const mid = (lands + leaves) / 2;
        const pose = strike(moves, "walk", mid / walker.cycle + 0.1);
        const heel = read(pose, `${side}Heel`)[0];
        const toe = read(pose, `${side}ToeBaseEnd`)[0];
        const x = spot(mid)[0] + ((heel + toe) / 2) * SIZE;
        prints.press("shoe", { sec, x, y: -slope * x - (side === "Left" ? 58 : 104), long: SHOE, side: side === "Right" ? 1 : -1, weight: 1.05, grains: 5 });
      }

  const cast = new Cast();
  reel(cast, film(from, song.at(bar + 2)), { pose: stroll, spot, end: song.at(bar + 2), bold: 3.5, thin: 1.9, trail: 0.95 });

  const childSize = SIZE * 0.6;
  const childCycle = (strideOf(moves, "child") * childSize) / walker.pace;
  const pair = [song.at(bar + 8), song.at(bar + 12)] as const;
  const grip = (sec: number): [number, number] => [track.x(sec) - 0.42 * SIZE - 0.2 * SIZE, 0.8 * SIZE + 6 * Math.sin((sec / walker.cycle) * Math.PI * 4)];
  const parent = (sec: number): Pose => {
    const pose = strike(moves, "walk", sec / walker.cycle + 0.1);
    holdCup(pose, { ripple: song.wave(sec) * 0.09 });
    const [x, y] = grip(sec);
    const [bodyX] = spot(sec);
    reach(pose, "LeftArm", "LeftForeArm", "LeftHand", [(x - bodyX) / SIZE, y / SIZE + 0.05, read(pose, "LeftArm")[2]], [-0.6, -1, 0]);
    const hand = read(pose, "LeftHand");
    put(pose, "LeftHandIndex1End", [hand[0] - 0.02, hand[1] - 0.09, hand[2]]);
    return nod(pose, 0.1 + raised(sec) * 0.24);
  };
  const kid = (sec: number): Pose => {
    const pose = posed(moves, "child", sec / childCycle, { head: 0.1 - raised(sec) * 0.2 });
    const [x, y] = grip(sec);
    const [bodyX] = kidSpot(sec);
    reach(pose, "RightArm", "RightForeArm", "RightHand", [(x - bodyX) / childSize, y / childSize - 0.05, read(pose, "RightArm")[2]], [0.3, -1, 0]);
    const hand = read(pose, "RightHand");
    put(pose, "RightHandIndex1End", [hand[0] + 0.02, hand[1] + 0.09, hand[2]]);
    return pose;
  };
  const kidSpot = (sec: number): [number, number] => {
    const x = track.x(sec) - 0.42 * SIZE - 0.5 * SIZE;
    return [x, -slope * x];
  };
  const both = [
    ...film(...pair).map((frame) => ({ ...frame, who: "parent" as const })),
    ...film(...pair).map((frame) => ({ ...frame, sec: frame.sec + 1e-5, who: "kid" as const })),
  ].sort((a, b) => a.sec - b.sec);
  const duo = new Cast();
  both.forEach((frame, index) => {
    const gap = (both[index + 2]?.sec ?? pair[1]) - frame.sec;
    const quick = smooth(0.2, 0.06, gap);
    const child = frame.who === "kid";
    stamp(duo, {
      sec: frame.sec,
      force: 0.8,
      pose: child ? kid : parent,
      spot: child ? kidSpot : spot,
      size: child ? childSize : SIZE,
      subs: quick < 0.2 ? 3 : 1,
      gap: Math.min(0.0165, gap / 5),
      bold: (child ? 2.7 : 3.4) * (frame.strong ? 1.25 : 1),
      thin: (frame.strong ? 2.5 : 1.75 - quick * 0.8) * (child ? 0.86 : 1),
      body: 0.8 - quick * 0.6,
      fade: 0.35 - quick * 0.27,
      hold: Math.max(0.02, Math.min(0.045, gap)),
    });
  });

  const sheet = prints.trace();
  const marks = sheet.table(gl);
  const pressed = prints.fill();
  const soles = pressed.table(gl);
  const points = line.table(gl);
  const near = engraved(6, { prop: "cup" });
  const spoken = asked.table(gl);
  const cut = scar.table(gl);
  const over = above.table(gl);
  const walkers = cast.table(gl);
  const pairs = duo.table(gl);

  const ground = (zoomed: { zoom: [number, number]; turn: number; lean: number; first?: boolean }) => (now: number, layout: Layout) => {
    const aloft = zoomed.first && layout.tall;
    const zoom = zoomed.zoom[layout.tall ? 1 : 0];
    const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius, turn: zoomed.turn, lean: zoomed.lean });
    const thick = thickness(zoom);
    const shared = { view, size: stage.size, now, grain: stage.grain.texture };
    stage.begin();
    stage.trace.draw({ ...shared, points: soles, first: 0, last: pressed.upTo(now + 0.02), line: { width: 1, press: 0.1, shade: 0.34 }, tapered: true, seed: 5.9 });
    stage.trace.draw({ ...shared, points: marks, first: 0, last: sheet.upTo(now + 0.02), line: { width: 1, press: 0.3, shade: 1 }, tapered: true, seed: 2.3 });
    const words = { width: Math.min(5.6, voice(zoom).width), press: 0.2, shade: 1 };
    if (aloft) stage.trace.draw({ ...shared, points: over, first: 0, last: above.count, line: words, tapered: true, seed: 3.1 });
    else {
      stage.trace.draw({ ...shared, points: spoken, first: 0, last: asked.count, line: words, tapered: true, seed: 3.1 });
      stage.trace.draw({ ...shared, points: cut, first: 0, last: scar.count, line: { width: 19, press: 0.16, shade: 1 }, tapered: true, seed: 5.3 });
    }
    stage.trace.draw({ ...shared, points, first: Math.max(aloft ? line.upTo(blast) : 0, line.upTo(now) - 44000), last: line.upTo(now), step: zoom < 0.8 ? 3 : 1, line: { width: 2.3 * thick, swing: 27, press: 0.2, shade: 1 }, soft: 30 / Math.max(1, zoom) });
    for (const [table, list] of [[walkers, cast], [pairs, duo]] as const) stage.cast.draw({ ...shared, poses: table, mesh: near, which: seen(list, now, view, layout), ink: { width: thick, veil: 0.92, press: 0.3 }, light: LIGHT });
    stage.finish(view, { bottom: -6000, top: 6000, soft: 34, ash: 1, needle: needle(now, layout, zoom), lamp: LAMP });
  };

  const face = (since: number, until: number): Shot => {
    const pace = 190;
    const wide = 3000;
    const lifted = song.at(bar + 2, 12);
    const near = (sec: number) => smooth(lifted - song.step * 7, lifted + 0.06, sec);
    const calm = new Track(since - (wide * 0.62) / pace, until + 0.3, () => pace, (sec) => wobble(sec) * 0.24);
    const water = groundTrace(calm, song, { blips: false });
    const exposed = film(since, until);
    const drinking = (sec: number): Pose => sip(nod(strike(moves, "walk", sec / walker.cycle + 0.1), 0.12 - raised(sec) * 0.1 - near(sec) * 0.06), { near: near(sec), height: 1.24, ripple: song.wave(sec) * 0.09 });
    const place = (sec: number): [number, number] => {
      const pose = drinking(sec);
      const surface = read(pose, "PropD");
      return [calm.x(sec) - surface[0] * SIZE, calm.y(sec) - (surface[1] + 0.003) * SIZE];
    };
    const dry = (sec: number): Pose => {
      const pose = drinking(sec);
      for (const [joint, dx, dy] of [["PropD", 0, 0], ["PropE", 0, 0.1], ["PropF", 0.1, 0]] as const) put(pose, joint, [dx, -60 + dy, 0]);
      return pose;
    };
    const heads = new Cast();
    const early = Array.from({ length: 24 }, (_, index) => ({ sec: since - (24 - index) * song.step * 4 }));
    reel(heads, [...early, ...exposed], { pose: dry, spot: place, end: until, bold: 2.5, thin: 1.5, trail: 0.8, subs: 3 });
    const mesh = engraved(7, { prop: "cup", fine: 3, head: 7, neck: [3.4, 3.92], crown: -0.1 });
    const poses = heads.table(gl);
    const surface = water.table(gl);
    return {
      from: since,
      draw: (now, layout) => {
        const zoom = layout.tall ? 6.4 : 6.2;
        const view = drumView(layout, [calm.x(now), calm.y(now)], { zoom, radius: wide / (Math.PI * 2), turn: 0.22, lean: 0.03 });
        const shared = { view, size: stage.size, now, grain: stage.grain.texture };
        const fresh = Math.max(exposed.findLast((frame) => frame.sec <= now)?.sec ?? since, since);
        const behind = { ...shared, points: surface, line: { width: 1.5, swing: 9, press: 0.24, shade: 1 }, soft: 20 };
        stage.begin();
        stage.trace.draw({ ...behind, first: 0, last: water.upTo(now) });
        stage.cast.draw({ ...shared, poses, mesh, which: seen(heads, now, view, layout, { turns: 0.9 }), ink: { width: 1, veil: 0.96, press: 0.3 }, light: LIGHT });
        stage.trace.draw({ ...behind, first: water.upTo(fresh - 0.1), last: water.upTo(now) });
        stage.finish(view, { bottom: -6000, top: 6000, soft: 34, ash: 1, needle: needle(now, layout, zoom), lamp: LAMP });
      },
    };
  };

  const shots: Shot[] = [
    { from, draw: ground({ zoom: [1.12, 1.42], turn: 0.3, lean: 0.06, first: true }) },
    face(song.at(bar + 2), song.at(bar + 4)),
    { from: song.at(bar + 4), draw: ground({ zoom: [2.9, 3.4], turn: 0.24, lean: 0.03 }) },
    { from: song.at(bar + 6), draw: ground({ zoom: [1.7, 2.2], turn: 0.34, lean: 0.05 }) },
    { from: song.at(bar + 8), draw: ground({ zoom: [1.14, 1.24], turn: 0.32, lean: 0.06 }) },
    { from: song.at(bar + 10), draw: ground({ zoom: [1.74, 1.78], turn: 0.26, lean: 0.04 }) },
    { from: song.at(bar + 12), draw: ground({ zoom: [0.42, 0.4], turn: 0.66, lean: 0.13 }) },
  ];
  return { from, to, draw: (now, layout) => shots.findLast((shot) => now >= shot.from - 1e-4)!.draw(now, layout) };
};
