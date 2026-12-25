import { Cast } from "../../stage/src/cast.ts";
import { engraved } from "../../stage/src/figure.ts";
import { posed, strideOf, type Name } from "../../stage/src/people.ts";
import { holdCup, nod, read, stand, strike, type Pose } from "../../stage/src/pose.ts";
import { Trace } from "../../stage/src/trace.ts";
import { glide, mix, smooth, Track } from "../../stage/src/track.ts";
import { flatView, type View } from "../../stage/src/view.ts";
import { drumView, gainOf, heft, LAMP, LIGHT, ridge, seen, SIZE, thickness, voice, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, note, stamp, scribble } from "../ink.ts";
import { needleOf } from "../needle.ts";
import { question } from "../question.ts";
import { merged, reel, sparse, type Frame } from "../reel.ts";
import { between, foldOf, inside, lods, PITCH, strata } from "../strata.ts";
import { Walker } from "../walker.ts";

const PASSERS: Array<{ name: Name; off: number; size: number; until: number }> = [
  { name: "porter", off: 5.4, size: 1, until: 1.4 },
  { name: "elder", off: 4.3, size: 0.96, until: 2 },
  { name: "commuter", off: 3.35, size: 1, until: 2.6 },
  { name: "child", off: 2.6, size: 0.6, until: 3.2 },
  { name: "strider", off: 1.7, size: 1, until: 3.9 },
];

const OWN = 9;

export const settle = (kit: Kit): Scene => {
  const { song, moves, stage } = kit;
  const { from, to, bar } = song.section("outro");
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const needle = needleOf(song);
  const alone = song.at(bar + 4);
  const dark = song.at(bar + 8);
  const kicks = song.hits("kick", { from, to });
  const snare = song.hits("snare", { from, to });
  const riff = song.hits("buried", { from, to });
  const glides = sparse(song.hits("screams", { from, to }).map((hit) => hit.sec));
  const loosen = song.hits("loosen", { from, to });
  const asks = song.hits("ask", { from, to });
  const signs = song.hits("needle", { from, to });
  const [answer, trace] = [signs[0]!.sec, signs[1]!.sec];

  const turnTo = (Math.round((loosen[0]!.sec - 0.46) / walker.cycle + 0.1) - 0.1) * walker.cycle;
  const hips = (sec: number) => read(strike(moves, "stop", Math.max(0, sec - turnTo)), "Hips")[0];
  const slowing = (sec: number) => (sec < turnTo ? walker.pace : (Math.max(0, hips(sec + 0.07) - hips(sec - 0.07)) / 0.14) * SIZE);
  const stroll = (sec: number): Pose => {
    if (sec < turnTo) return walker.at(sec, { head: 0.1 });
    const pose = strike(moves, "stop", sec - turnTo);
    holdCup(pose, { ripple: song.wave(sec) * 0.09 });
    return nod(pose, 0.1);
  };

  const strip = (() => {
    const radius = (walker.pace * song.bar * 16) / (Math.PI * 2);
    const slope = PITCH / (radius * Math.PI * 2);
    const start = song.at(bar - 18);
    const track = new Track(start, dark + 0.2, () => walker.pace, (_, x) => -slope * x);
    const line = groundTrace(track, song);
    const cast = new Cast();
    const props: string[] = [];
    const place = (off: number) => (sec: number): [number, number] => {
      const x = track.x(sec) - off * SIZE;
      return [x, -slope * x];
    };
    const every = (since: number, until: number, step: number) => Array.from({ length: Math.floor((until - since) / (song.step * step)) }, (_, index) => since + index * song.step * step);
    const walk = (name: Name, size: number) => (sec: number) => posed(moves, name, sec / ((strideOf(moves, name) * size * SIZE) / walker.pace));
    const past: Name[] = ["marcher", "stroller", "elder", "strider", "limper", "commuter", "stooped", "porter"];
    const crowd = every(start, from - 0.05, 2).map((sec, index) => ({ sec, name: past[Math.floor(index / 5) % 8]!, strong: index % 5 === 2 }));
    const marks: Array<{ sec: number; run: () => void }> = [];
    for (const { sec, name, strong } of crowd) marks.push({ sec, run: () => stamp(cast, { sec, force: 0.8, pose: walk(name, 1), spot: place(0.42), subs: 2, bold: strong ? 4 : 2.8, thin: strong ? 2.4 : 1.7 }) });
    const beats = [...kicks, ...snare, ...riff].filter((hit) => hit.sec < alone - 1e-3).sort((a, b) => a.sec - b.sec);
    for (const { name, off, size, until } of PASSERS)
      beats.forEach((hit, index) => {
        if (hit.sec > song.at(bar + until) || (hit.midi && index % 2 === Math.round(off) % 2)) return;
        const strong = hit.midi === 0;
        marks.push({ sec: hit.sec, run: () => stamp(cast, { sec: hit.sec, force: 0.8, pose: walk(name, size), spot: place(off), size: size * SIZE, group: 1, subs: 3, bold: strong ? 3.6 : 2.6, thin: strong ? 2.2 : 1.6 }) });
      });
    const own: Frame[] = [...riff.filter((hit) => hit.sec < alone - 1e-3), ...kicks.filter((hit) => hit.sec < alone - 1e-3)].map((hit) => ({ sec: hit.sec }));
    for (const sec of glides) if (sec < dark) own.push({ sec });
    own.sort((a, b) => a.sec - b.sec);
    const frames = merged(own.filter((frame, index) => index === 0 || frame.sec - own[index - 1]!.sec > 0.02), snare.filter((hit) => hit.sec < dark));
    let before = 0;
    for (const { run } of marks.sort((a, b) => a.sec - b.sec)) {
      run();
      for (; before < cast.count; before++) props.push("any");
    }
    const passing = cast.count;
    reel(cast, frames, { pose: stroll, spot: place(0.42), end: dark, bold: 3.2, thin: 2.1, trail: 0, stay: 0.34, group: 2 });
    const drops = [...kicks, ...snare].filter((hit) => hit.sec < alone - 1e-3).map((hit) => hit.sec);
    const rises = glides.filter((sec) => sec >= alone && sec < dark);
    const level = (now: number) => {
      const laid = drops.reduce((sum, sec) => sum + smooth(0, 0.09, now - sec), 0);
      const piled = rises.reduce((sum, sec, index) => sum + smooth(0, 0.06, now - sec) * (index < 40 ? 0.5 : 1), 0);
      const total = rises.reduce((sum, _, index) => sum + (index < 40 ? 0.5 : 1), 0);
      return Math.min(-6, -620 + laid * 105) + (piled / total) * 1150;
    };
    return { track, slope, radius, line, points: line.table(gl), cast, poses: cast.table(gl), passing, level };
  })();
  const near = engraved(6, { prop: "cup" });
  const other = engraved(4);

  const drum = (now: number, layout: Layout) => {
    const lone = now >= alone;
    const zoom = lone ? (layout.tall ? 1.32 : 1.12) : layout.tall ? 0.56 : 0.72;
    const { track, slope, radius, line, points, cast, poses, passing, level } = strip;
    const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius, turn: lone ? 0.32 : 0.56, lean: lone ? 0.06 : 0.1 });
    const thick = thickness(zoom);
    const shared = { view, size: stage.size, now, grain: stage.grain.texture };
    const ink = { width: thick, veil: 0.9, press: 0.36 };
    stage.begin();
    stage.trace.draw({ ...shared, points, first: Math.max(0, line.upTo(now) - 30000), last: line.upTo(now), step: zoom < 0.8 ? 2 : 1, line: { ...ridge(zoom, 2.2, 5.4, 3), swing: 27, press: 0.26, shade: 1 }, soft: 30 });
    const others = seen(cast, now, view, layout, { to: passing, wide: 1 });
    const own = seen(cast, now, view, layout, { from: passing, wide: 1 });
    const weights = heft(cast, others, now, zoom).map((value, index) => (cast.groups[others[index]!] ? value : 1));
    stage.cast.draw({ ...shared, poses, mesh: other, which: others, heft: weights, ink, light: LIGHT });
    stage.cast.draw({ ...shared, poses, mesh: near, which: own, heft: heft(cast, own, now, zoom), ink, light: LIGHT });
    stage.finish(view, { bottom: -1e6, top: 1e6, soft: 34, ash: 1, tide: { level: level(now), slope, soft: 60 }, gain: gainOf(zoom), needle: needle(now, layout, zoom), lamp: LAMP });
  };

  const halt = loosen.at(-1)!.sec;
  const rest = trace + 0.75;
  const speed = (sec: number) => {
    if (sec < halt + 0.08) return slowing(sec);
    if (sec < asks[0]!.sec) return 200;
    if (sec < trace - 0.12) return 250;
    return sec < trace ? 120 : sec < rest ? 9 : 0;
  };
  const bowed = (sec: number) => smooth(trace, trace + 0.62, sec) * 0.56;

  const sheet = ({ bars, scale, close, calm }: { bars: number; scale: number; close: number; calm: number }) => {
    const first = alone;
    const asked = question({ from: asks[0]!.sec, to: answer, words: [asks[1]!.sec, asks[2]!.sec], scale, swing: 40 });
    const bodyAt = (track: Track) => (sec: number): number => (sec < turnTo ? track.x(sec) - 0.42 * SIZE : track.x(turnTo) - 0.42 * SIZE);
    const probe = new Track(first, to, speed, undefined, { start: walker.pace * first, writings: [asked.writing] });
    const fold = foldOf(walker.pace * song.bar * bars, probe.x(to - 0.1), 330);
    const track = new Track(first, to, speed, (sec, x) => fold.y(x) + asked.settle(sec), { start: walker.pace * first, writings: [asked.writing] });
    const body = bodyAt(track);
    const { line: upper, cast, props } = strata(kit, fold, walker.pace, first);
    const folded = new Trace();
    let row = fold.row(walker.pace * first);
    for (let index = 0; index < track.count; index += 1) {
      const sec = first + index / track.rate;
      if (asked.lifted(sec)) {
        folded.lift();
        continue;
      }
      const x = track.xs[index]!;
      if (fold.row(x) !== row && !(sec > asks[0]!.sec)) {
        folded.lift(4);
        row = fold.row(x);
      }
      const since = sec - Math.floor(sec / song.bar + 1e-6) * song.bar;
      const blip = sec < asks[0]!.sec && since < 0.024 ? 0.34 * Math.sin((since / 0.024) * Math.PI) : 0;
      if (index > 0 && sec > rest && index % 8) continue;
      folded.add(fold.x(x), track.ys[index]!, sec < halt ? song.wave(sec) + blip : blip, sec);
    }
    const dots = new Trace();
    const base = track.x(asked.from);
    const lean = fold.slope;
    for (const extra of asked.script.extras) {
      for (const [px, py] of extra.points) dots.add(fold.x(base) + px * asked.writing.scale, fold.y(base) - lean * px * asked.writing.scale + py * asked.writing.scale, 1, asked.from + extra.u * (asked.to - asked.from));
      dots.lift();
    }
    const spot = (sec: number): [number, number] => {
      const x = body(sec);
      return [fold.x(x), fold.y(x)];
    };
    const steps: Frame[] = glides.filter((sec) => sec >= first).map((sec) => ({ sec }));
    for (const hit of kicks) if (hit.sec >= first && !steps.some((frame) => Math.abs(frame.sec - hit.sec) < 0.03)) steps.push({ sec: hit.sec, weight: 1.1 });
    steps.sort((a, b) => a.sec - b.sec);
    reel(cast, merged(steps.filter((frame) => frame.sec < loosen[0]!.sec - 0.01), snare.filter((hit) => hit.sec >= first)), { pose: stroll, spot, end: loosen[0]!.sec, bold: 3.2, thin: 2.1, trail: 0, stay: 0.34, group: OWN });
    loosen.forEach((hit, index) => {
      const final = index === loosen.length - 1;
      stamp(cast, { sec: hit.sec, force: 0.9, pose: stroll, spot, subs: final ? 1 : 4, gap: 0.016, bold: final ? 4.2 : 3.5 - index * 0.28, thin: final ? 2.6 : 2.2 - index * 0.14, body: final ? 1 : 0.8, hold: 0.05, group: OWN });
    });
    const root = read(strike(moves, "stop", 2.3), "Hips")[0];
    const bows = 9;
    for (let index = 0; index < bows; index++) {
      const sec = trace + (index / (bows - 1)) * 0.62;
      const pose = stand(strike(moves, "stop", 2.3));
      holdCup(pose, { height: 1.1, ripple: 0 });
      nod(pose, 0.08 - bowed(sec));
      const x = track.x(sec) - (0.42 + root) * SIZE;
      const final = index === bows - 1;
      cast.expose({ pose, x: fold.x(track.x(sec)) - (track.x(sec) - x), y: fold.y(track.x(sec) - 0.42 * SIZE), size: SIZE, birth: sec, until: sec + 0.05, bold: final ? 3.2 : 2.2, thin: final ? 2.6 : 0.8, body: final ? 1 : 0.1, fade: 0.25, group: OWN, strike: final ? sec : trace });
    }
    while (props.length < cast.count) props.push("cup");
    const title = new Trace();
    const script = scribble("Thirty a Second", 21);
    const tall = 118;
    note(title, script, 210, fold.y(fold.shift + 210) - 40, tall, () => 0, fold.slope);
    const meshes = lods(props);
    const groups = new Map<string, number[]>();
    props.forEach((prop, index) => {
      const key = prop ?? "none";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(index);
    });
    return { close, calm, fold, track, upper, upperPoints: upper.table(gl), folded, foldedPoints: folded.table(gl), dots, dotPoints: dots.table(gl), title, titlePoints: title.table(gl), cast, poses: cast.table(gl), props, meshes };
  };
  type Sheet = ReturnType<typeof sheet>;
  const made = new Map<boolean, Sheet>();
  const sheetFor = (tall: boolean) => {
    const known = made.get(tall);
    if (known) return known;
    const one = sheet(tall ? { bars: 10, scale: 50, close: 0.84, calm: 0.84 } : { bars: 18, scale: 40, close: 1.7, calm: 1.12 });
    made.set(tall, one);
    return one;
  };

  const away = rest + 0.9;
  const full = song.at(172) + 1.7;
  const dry = to - 1.65;

  const flat = (now: number, layout: Layout) => {
    const { close, calm, fold, track, upper, upperPoints, folded, foldedPoints, dots, dotPoints, title, titlePoints, cast, poses, props, meshes } = sheetFor(layout.tall);
    const wide = now < song.at(bar + 12);
    const zoom = (wide ? (layout.tall ? 0.46 : 0.5) : now < trace ? close : calm) * layout.unit;
    const held = Math.min(now, rest);
    const here = flatView(layout.tip, [fold.x(track.x(held)), track.y(held)], zoom);
    const bottom = fold.y(track.x(to - 0.1)) - 330;
    const top = fold.y(0) + PITCH + 40;
    const fit = Math.min((layout.w * (layout.tall ? 0.93 : 0.9)) / (fold.around + 340), (layout.h * 0.92) / (top - bottom));
    const whole = flatView([layout.w / 2, layout.h / 2], [fold.around / 2, (top + bottom) / 2], fit);
    const u = smooth(away, full, now);
    const view: View = u > 0 ? between(here, whole, glide(zoom, fit, u)) : here;
    const scale = view.zoom / layout.unit;
    const thick = thickness(scale);
    const shared = { view, size: stage.size, now, grain: stage.grain.texture };
    const which = inside(cast, now, view, layout);
    const level = scale > 0.75 ? "near" : scale > 0.24 ? "far" : "tiny";
    stage.begin();
    stage.trace.draw({ ...shared, points: upperPoints, first: 0, last: upper.count, step: scale < 0.3 ? 2 : 1, line: { width: 2 * thick, swing: 27, press: 0.3, shade: 1 }, soft: 0 });
    const begun = folded.upTo(asks[0]!.sec);
    const written = folded.upTo(now);
    stage.trace.draw({ ...shared, points: foldedPoints, first: 0, last: Math.min(begun, written), step: 1, line: { ...ridge(scale, 2.2, mix(5.4, 1, u), 4), swing: 27, press: 0.26, shade: 1 }, soft: 30 });
    const spoke = mix(voice(scale).width, 3.2 * thick, u);
    stage.trace.draw({ ...shared, points: foldedPoints, first: begun, last: written, step: 1, line: { width: spoke, swing: 27, press: 0.2, shade: 1 }, soft: 30 });
    stage.trace.draw({ ...shared, points: dotPoints, first: 0, last: dots.count, line: { width: spoke * 0.95, press: 0.2, shade: 1 }, tapered: true, seed: 3.1 });
    stage.trace.draw({ ...shared, points: titlePoints, first: 0, last: title.count, line: { width: 7 * mix(1, thick / 3.6, u), press: 0.3, shade: 1 }, tapered: true, seed: 6.1 });
    for (const [prop, mesh] of meshes) {
      const list = which.filter((index) => props[index] === prop);
      if (!list.length) continue;
      const weights = heft(cast, list, now, scale, { most: 0.02 }).map((value, index) => (cast.groups[list[index]!] === OWN ? value : 1));
      stage.cast.draw({ ...shared, poses, mesh: mesh[level], which: list, heft: weights, ink: { width: thick * (level === "tiny" ? 1.35 : 1), veil: 0.9, press: 0.38 }, light: LIGHT });
    }
    const lifted = smooth(rest + 0.15, rest + 0.95, now);
    stage.finish(view, {
      bottom,
      top,
      soft: mix(40, 90, u),
      sides: [-170, fold.around + 170],
      ash: 0,
      layer: { around: fold.around, pitch: PITCH, from: walker.pace * song.at(108) - fold.shift, to: walker.pace * song.at(159) - fold.shift },
      gain: mix(gainOf(scale), 0.34, smooth(0.35, 0.15, scale)),
      needle: needle(now, layout, zoom / layout.unit, { lift: lifted * 1.6, show: 1 - smooth(rest + 0.5, rest + 0.95, now) }),
      glaze: { x: mix(fold.around + 5200, -4600, smooth(full - 1.4, dry, now)), show: now > full - 1.5 ? 1 : 0, far: 1 },
    });
  };

  return { from, to, draw: (now, layout) => (now < dark ? drum(now, layout) : flat(now, layout)), warm: (layout) => void sheetFor(layout.tall) };
};
