import { Cast } from "../../stage/src/cast.ts";
import { engraved } from "../../stage/src/figure.ts";
import { Trace } from "../../stage/src/trace.ts";
import { glide, mix, smooth, Track } from "../../stage/src/track.ts";
import { drumView, gainOf, LAMP, LIGHT, needleSize, rate, seen, SIZE, thickness, type Kit, type Layout, type Scene } from "../frame.ts";
import { groundTrace, note, scribble, stamp } from "../ink.ts";
import { question } from "../question.ts";
import { Walker } from "../walker.ts";

export const opening = ({ song, moves, stage }: Kit): Scene => {
  const cold = song.section("cold");
  const intro = song.section("intro");
  const { gl } = stage;
  const walker = new Walker(song, moves);
  const fast = walker.pace * 1.6;
  const around = fast * song.bar * 8;
  const radius = around / (Math.PI * 2);
  const pitch = 640;
  const slope = pitch / around;
  const scream = song.hits("screams", { tag: "scream-1" });
  const hush = scream.at(-1)!.sec + 0.012;
  const crawl = 150;
  const speed = (sec: number) => mix(crawl, fast, smooth(hush, intro.from, sec));
  const ask = song.hits("ask", { from: intro.from, to: intro.to });
  const asked = question({ from: ask[0]!.sec, to: ask[3]!.sec + song.step * 1.6, scale: 58 });
  const fused = scream.findIndex((hit, index) => index > 0 && hit.sec - scream[index - 1]!.sec < 1 / 28);
  const swayAt = (sec: number) => {
    if (sec < scream[fused]!.sec) return 0;
    const late = Math.min(sec, hush);
    let index = scream.findLastIndex((hit) => hit.sec <= late);
    const next = scream[index + 1];
    const cycle = index - fused + (next ? (late - scream[index]!.sec) / (next.sec - scream[index]!.sec) : 0);
    return 9 * smooth(scream[fused]!.sec, scream[fused]!.sec + 0.5, sec) * Math.sin((cycle / 12) * Math.PI * 2) * (1 - smooth(hush, intro.from, sec));
  };
  const track = new Track(0, intro.to + 0.4, speed, (sec, x) => -slope * x + asked.settle(sec) + swayAt(sec), { writings: [asked.writing] });
  const ground = groundTrace(track, song, {
    blips: false,
    wave: (sec) => (sec < hush ? 0 : song.wave(sec) * smooth(intro.from - 0.02, intro.from + 0.01, sec)),
    skip: asked.lifted,
  });
  const marks = new Trace();
  asked.dots(marks, track, slope);
  const titles = { wide: new Trace(), tall: new Trace() };
  const start = track.x(song.at(5, 3));
  note(titles.wide, scribble("Thirty a Second", 4), start, -slope * start - 108, 34, () => -1e6, slope);
  note(titles.tall, scribble("Thirty", 4), start - 60, -slope * start - 128, 47, () => -1e6, slope);
  note(titles.tall, scribble("a Second", 6), start - 40, -slope * start - 254, 47, () => -1e6, slope);

  const nicks = new Trace();
  scream.forEach((hit, index) => {
    const tall = 58 * hit.vel ** 0.85 * (index % 2 ? 0.72 : 1);
    const x = track.x(hit.sec);
    const steps = 10;
    for (let step = 0; step <= steps; step++) {
      const s = 1 - (step / steps) * 1.42;
      nicks.add(x - (s * s * tall * tall) / 1500 + Math.sin(index * 12.9 + s * 2) * 0.35, -slope * x + swayAt(hit.sec) + s * tall, 0.5 + 0.7 * (1 - Math.abs(s)) + 0.25 * s, hit.sec + step * 0.0011);
    }
    nicks.lift();
  });

  const cast = new Cast();
  const snare = song.hits("snare", { from: intro.from, to: intro.to });
  const beats = [...song.hits("quakes", { tag: "tom" }).filter((hit) => !snare.some((other) => Math.abs(other.sec - hit.sec) < 0.02)), ...snare].sort((a, b) => a.sec - b.sec);
  for (const hit of beats)
    stamp(cast, {
      sec: hit.sec,
      force: hit.vel,
      pose: (sec) => walker.at(sec),
      spot: (sec) => {
        const x = track.x(sec) - 0.42 * SIZE;
        return [x, -slope * x];
      },
      bold: snare.includes(hit) ? 4 : 3,
      thin: snare.includes(hit) ? 2.8 : 2,
    });
  const mesh = engraved(6, { prop: "cup" });
  const poses = cast.table(gl);
  const line = ground.table(gl);
  const written_ = marks.table(gl);
  const named = { wide: titles.wide.table(gl), tall: titles.tall.table(gl) };
  const cuts = nicks.table(gl);
  const spoken = ground.upTo(asked.from);
  const end = track.y(intro.to);
  const steps = [intro.bar, intro.bar + 4, intro.bar + 8, intro.bar + 12, intro.bar + 16];

  const shot = (now: number, layout: Layout) => {
    const wide = layout.tall ? [1.24, 0.76, 0.44, 0.8] : [1.16, 0.76, 0.49, 1.02];
    const turns = [0.3, 0.5, 0.74, 0.3];
    const leans = [0.08, 0.12, 0.17, -0.2];
    if (now < hush) {
      const u = rate(0, hush, now);
      return { zoom: glide(8.4, 6.2, u), turn: 0.16, lean: 0.03 };
    }
    if (now < intro.from) {
      const u = smooth(0, 1, rate(hush, intro.from, now)) ** 1.15;
      return { zoom: glide(6.2, wide[0]!, u), turn: mix(0.16, turns[0]!, u), lean: mix(0.03, leans[0]!, u) };
    }
    const stop = Math.min(3, steps.findLastIndex((bar) => now >= song.at(bar) - 1e-3));
    return { zoom: wide[stop]!, turn: turns[stop]!, lean: leans[stop]! };
  };

  return {
    from: cold.from,
    to: intro.to,
    draw: (now, layout) => {
      const { zoom, turn, lean } = shot(now, layout);
      const at: [number, number] = [track.x(now), track.y(now)];
      const view = drumView(layout, at, { zoom, radius, turn, lean });
      const thick = thickness(zoom);
      const shared = { view, size: stage.size, now, grain: stage.grain.texture };
      const early = now < intro.from + 0.05;
      stage.begin();
      stage.trace.draw({ ...shared, points: written_, first: 0, last: marks.count, line: { width: 2.5 * thick, press: 0.25, shade: 1 }, tapered: true, seed: 3.1 });
      const shape = layout.tall ? "tall" : "wide";
      stage.trace.draw({ ...shared, points: named[shape], first: 0, last: titles[shape].count, line: { width: 2.6 * thick, press: 0.25, shade: 1 }, tapered: true, seed: 3.1 });
      if (early || at[0] < around) stage.trace.draw({ ...shared, points: cuts, first: 0, last: nicks.upTo(now), line: { width: 2.4, press: 0.2, shade: 1, fade: 0.09, thin: 0.72 }, tapered: true, seed: 5.3 });
      const scored = ground.upTo(now);
      const plain = Math.min(scored, spoken);
      const rough = { swing: 27, press: 0.32, shade: 1 };
      stage.trace.draw({ ...shared, points: line, first: Math.max(0, plain - 30000), last: plain, step: zoom < 0.7 ? 2 : 1, line: { width: 1.8 * thick, ...rough }, soft: 34 / Math.max(1, zoom) });
      stage.trace.draw({ ...shared, points: line, first: spoken, last: scored, line: { width: 2.8 * thick, ...rough }, soft: 34 });
      stage.cast.draw({ ...shared, poses, mesh, which: seen(cast, now, view, layout), ink: { width: thick, veil: 0.85, press: 0.42 }, light: LIGHT });
      const jump = scream.findLast((hit) => hit.sec <= now);
      const kick = now < hush && jump ? jump.vel * Math.exp(-(now - jump.sec) * 26) * Math.cos((now - jump.sec) * 210) : song.wave(now) * 0.5;
      stage.finish(view, {
        bottom: end - 330,
        top: 640,
        gain: gainOf(zoom),
        soft: 34,
        ash: 0,
        needle: { angle: 0.13, scale: needleSize(layout, zoom), lift: 0, show: 1, flex: [kick * 10, kick * 16] },
        lamp: LAMP,
      });
    },
  };
};
