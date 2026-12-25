import type { View } from "../../stage/src/view.ts";
import { Trace } from "../../stage/src/trace.ts";
import { glide, mix, smooth, Track } from "../../stage/src/track.ts";
import { drumView, gainOf, LAMP, needleSize, rate, thickness, type Kit, type Layout, type Scene } from "../frame.ts";
import { note, scribble } from "../ink.ts";
import { latest } from "../needle.ts";
import { question } from "../question.ts";
import { CYCLE, LONG, quake } from "./quake.ts";

type Beat = { sec: number; size: number };
type Shot = { from: number; draw: (now: number, layout: Layout) => void };

const LENS = 1.25;

const span = (view: View, layout: Layout): [number, number] => {
  const wide = view.drum * view.zoom * LENS;
  const edge = (px: number) => view.drum * (Math.asin(Math.max(-1, Math.min(1, Math.sin(view.turn) + px / wide))) - view.turn);
  return [edge(-view.tip[0] - 60), edge(layout.w - view.tip[0] + 60)];
};

export const record = ({ song, stage }: Kit): Scene => {
  const { from, bar } = song.section("build2");
  const blast = song.at(bar + 16);
  const to = song.at(bar + 16, 4);
  const { gl } = stage;
  const at = (offset: number, step = 0) => song.at(bar + offset, step);
  const inside = { from: song.at(68), to: blast };
  const screams = song.hits("screams", { tag: "scream-5" });
  const hearts = song.hits("quakes", { ...inside, tag: "heart" });
  const snares = song.hits("snare", inside);
  const kicks = song.hits("kick", inside);
  const knock = song.hits("knock", { from, to: blast })[0]!.sec;
  const words = song.hits("question", { from, to: blast }).map((hit) => hit.sec);
  const silence = at(15);

  const beats: Beat[] = [
    ...screams.map((hit, index) => ({ sec: hit.sec, size: hit.vel * (index % 2 ? 0.78 : 1) })),
    ...hearts.map((hit) => ({ sec: hit.sec, size: hit.vel * (hit.sec < from - 0.01 ? 0.8 : 1.55) })),
    ...snares.map((hit) => ({ sec: hit.sec, size: hit.vel * 1.5 })),
    ...kicks.map((hit) => ({ sec: hit.sec, size: hit.vel * 0.6 })),
  ].sort((a, b) => a.sec - b.sec);

  const packets = (stretch: number, decay: number) => {
    let head = 0;
    let tail = 0;
    return (sec: number) => {
      while (head < beats.length && beats[head]!.sec <= sec) head++;
      while (tail < head && (sec - beats[tail]!.sec) * stretch > LONG) tail++;
      let sum = 0;
      for (let one = tail; one < head; one++) {
        const u = (sec - beats[one]!.sec) * stretch;
        sum += beats[one]!.size * quake(u) * Math.exp(-u * decay);
      }
      return sum;
    };
  };

  const single = (sec: number) => {
    const index = screams.findLastIndex((hit) => hit.sec <= sec);
    if (index < 0) return 0;
    const hit = screams[index]!;
    const next = screams[index + 1]?.sec ?? silence;
    const u = Math.min(1, (sec - hit.sec) / (next - hit.sec));
    const squeeze = mix(1.7, 0.42, rate(at(14), silence, sec) ** 0.8);
    return hit.vel * (index % 2 ? 0.72 : 1) * squeeze * Math.sin(Math.PI * 2 * u ** 0.86) * (1 + 0.22 * Math.sin(Math.PI * 4 * u));
  };

  const roll = (options: { since: number; until: number; speed: (sec: number) => number; length: number; pitch: number; shake: (sec: number) => number; swing: number }) => {
    const { since, until, speed, length, pitch, shake, swing } = options;
    const uneven = (x: number) => pitch * 0.05 * (Math.sin((x / length) * 7.1 + 1) + 0.6 * Math.sin((x / length) * 3.3 + 4));
    const track = new Track(since, until, speed, (_, x) => (-pitch * x) / length + uneven(x), { rate: 2400 });
    const trace = new Trace();
    for (let index = 0; index < track.count; index++) {
      const sec = since + index / track.rate;
      const mark = (sec / song.bar) % 1;
      const blip = mark < 0.012 ? 0.3 * Math.sin((mark / 0.012) * Math.PI) : 0;
      const x = track.xs[index]!;
      trace.add(x, track.ys[index]!, swing * (shake(sec) + blip) + 0.5 * Math.sin(x * 0.021) + 0.35 * Math.sin(x * 0.057 + 2), sec);
    }
    const points = trace.table(gl);
    const place = (sec: number) => Math.max(0, Math.min(track.count, Math.round((sec - since) * track.rate)));
    return {
      track,
      spot: (now: number): [number, number] => [track.x(now), track.y(now)],
      draw: (now: number, view: View, layout: Layout, line: { width: number; older: number; step?: number; soft: number }) => {
        const [left, right] = span(view, layout);
        const rows = Math.ceil((layout.h - view.tip[1]) / (pitch * view.zoom * LENS)) + 3;
        for (let row = rows; row >= 0; row--) {
          const x = view.at[0] - row * length;
          if (x + right < track.xs[0]!) continue;
          const first = place(track.when(x + left));
          const last = row ? Math.min(place(now), place(track.when(x + right))) : place(now) + 1;
          stage.trace.draw({
            view: { ...view, at: [x, view.at[1]] },
            size: stage.size,
            now,
            grain: stage.grain.texture,
            points,
            first,
            last,
            step: line.step ?? 1,
            line: { width: row ? line.older : line.width, swing: 1, press: 0.3, shade: 1 },
            soft: line.soft,
            liveSince: row ? 1e6 : now - 0.06,
            seed: 1.7 + row,
          });
        }
      },
    };
  };

  const whip = (now: number) => {
    const hit = latest(beats as never, now) as Beat | undefined;
    return hit ? hit.size * Math.exp(-(now - hit.sec) * 22) * Math.cos((now - hit.sec) * 160) : 0;
  };

  const seismic = (speed: number, cycle: number, tremor: number, decay: number) => {
    const sum = packets((speed / cycle) * CYCLE, decay);
    return (sec: number) => mix(0.8, 1.25, rate(at(1), at(5), sec)) * sum(sec) + tremor * song.tremor(sec);
  };
  const steady = (options: { first: number; until: number; back: number; speed: number; pitch: number; swing: number; shake: (sec: number) => number }) =>
    roll({ ...options, since: at(options.first - options.back), until: at(options.until) + 0.2, speed: () => options.speed, length: options.speed * song.bar });

  const RADIUS = 1400;
  const full = (RADIUS * Math.PI) / song.bar;
  const far = roll({
    since: at(-24),
    until: at(4) + 0.2,
    speed: (sec) => full * (sec < from ? 1 : mix(0.16, 1, smooth(from + 0.5 * song.bar, at(2), sec))),
    length: RADIUS * Math.PI,
    pitch: 86,
    swing: 36,
    shake: seismic(full, 20, 1.3, 0.25),
  });
  const middle = steady({ first: 4, until: 8, back: 9, speed: 1380, pitch: 165, swing: 62, shake: seismic(1380, 13, 1, 0.3) });
  const near = steady({ first: 8, until: 12, back: 8, speed: 700, pitch: 150, swing: 74, shake: seismic(700, 10.5, 0.7, 0.5) });
  const close = steady({ first: 12, until: 14, back: 6, speed: 360, pitch: 120, swing: 60, shake: seismic(360, 9, 0.4, 0.9) });
  const tight = steady({ first: 14, until: 15, back: 4, speed: 172, pitch: 104, swing: 62, shake: single });

  const label = new Trace();
  const start = far.track.x(from);
  note(label, scribble("Redoubt, 28 March 2009", 5), start - 1090, far.track.y(from) + 13, 40, () => -1e6, 86 / (RADIUS * Math.PI));
  const labelled = label.table(gl);

  const rolled = (since: number, source: typeof far, options: { radius: number; zoom: [number, number]; before?: [number, number]; turn: number; lean: number; soft: number; width: number; older: number; label?: boolean; step?: number }): Shot => ({
    from: since,
    draw: (now, layout) => {
      const { radius, zoom, before, turn, lean, soft, width, older } = options;
      const shape = layout.tall ? 1 : 0;
      const u = 1 - (1 - rate(since, since + 0.12, now)) ** 3;
      const size = before ? glide(before[shape], zoom[shape], u) : zoom[shape];
      const view = drumView(layout, source.spot(now), { zoom: size, radius, turn, lean });
      const thick = thickness(size);
      stage.begin();
      if (options.label) stage.trace.draw({ view, size: stage.size, now, grain: stage.grain.texture, points: labelled, first: 0, last: label.count, line: { width: 2.6 * thick, press: 0.25, shade: 1 }, tapered: true, seed: 3.1 });
      source.draw(now, view, layout, { width: width * thick, older: older * thick, soft, step: options.step ?? 1 });
      const jolt = whip(now);
      stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: 0, gain: gainOf(size), needle: { angle: 0.13, scale: needleSize(layout, size), lift: 0, show: 1, flex: [jolt * 12, jolt * 18] }, lamp: LAMP });
    },
  });

  const ending = (): Shot => {
    const zooms = [7.4, 4.4] as const;
    const radius = 2600;
    const length = 3700;
    const pitch = 75;
    const asked = question({ from: words[0]!, to: words[3]!, words: [words[1]!, words[2]!], scale: 6.6, swing: 9 });
    const speed = (sec: number) => {
      if (sec < knock + 0.012) return 60;
      if (sec < words[0]!) return 16 / (words[0]! - knock - 0.012);
      if (sec < blast) return 80;
      return mix(80, 2500, smooth(blast, blast + 0.12, sec));
    };
    const track = new Track(silence - 4, to + 0.1, speed, (sec) => (sec < blast ? asked.settle(sec) : 0), { rate: 2400, writings: [asked.writing] });
    const burst = (sec: number) => {
      const since = sec - blast;
      if (since < 0) return 0;
      const uneven = 0.66 + 0.2 * Math.sin(since * 61 + 0.6) + 0.14 * Math.sin(since * 143 + 2);
      return song.tremor(sec) * mix(60, 350, smooth(0, 0.07, since)) * uneven;
    };
    const line = new Trace();
    let open = false;
    for (let index = 0; index < track.count; index++) {
      const sec = track.from + index / track.rate;
      if (asked.lifted(sec)) {
        if (open) line.lift();
        open = false;
        continue;
      }
      line.add(track.xs[index]!, track.ys[index]!, burst(sec), sec);
      open = true;
    }
    const dots = new Trace();
    asked.dots(dots, track);

    const cut = new Trace();
    const struck = track.x(knock);
    for (let step = 0; step <= 26; step++) {
      const s = 1 - (step / 26) * 1.5;
      cut.add(struck - s * s * 3.4 + Math.sin(s * 3) * 0.3, s * 84, 0.55 + 0.6 * (1 - Math.abs(s) ** 1.6) + 0.25 * s, knock + step * 0.0009);
    }

    const sheet = new Trace();
    const home = track.x(blast);
    const share = 0.42;
    const stretch = ((length / song.bar) / 20) * CYCLE;
    for (let row = 1; row <= 24; row++) {
      const count = 3300;
      for (let index = 0; index <= count; index++) {
        const u = index / count - share;
        const sec = silence + (u - row + 1) * song.bar - 1e-3;
        const real = sec < silence - 1e-3 ? sec : silence;
        let sum = 0;
        for (const beat of beats) {
          if (beat.sec > real) break;
          const age = (real - beat.sec) * stretch;
          if (age < LONG) sum += beat.size * quake(age) * Math.exp(-age * 0.25);
        }
        const grown = mix(0.8, 2.1, rate(from, at(13), real));
        const x = home + u * length;
        sheet.add(x, 250 + (row - 1) * pitch - pitch * u + 4 * Math.sin(row * 7.1 + u), 30 * grown * (sum * (real < at(14) ? 1 : 0.7) + 1.3 * song.tremor(real)), -1e6);
      }
      sheet.lift();
    }

    const zoomAt = (since: number, shape: 0 | 1) => glide(zooms[shape], shape ? 0.56 : 0.5, since < 0 ? 0 : 1 - (1 - Math.min(1, since / 0.26)) ** 3);
    const spreadAt = (since: number, shape: 0 | 1) => (150 + 3400 * (1 - (1 - Math.min(1, since / 0.24)) ** 2)) / (zoomAt(since, shape) * LENS);
    const thrown = new Trace();
    for (let index = 0; index < 96; index++) {
      const roll = (salt: number) => (Math.sin(index * 127.1 + salt * 311.7) * 43758.5453) % 1;
      const angle = index * 2.39996 + roll(1) * 0.3;
      const start = 8 * 1.9 ** Math.abs(roll(2) * 2);
      const reached = start * 2.6 ** (1.2 + 3.6 * Math.abs(roll(3)));
      const wide = 0.5 + Math.abs(roll(4));
      let since = 0;
      for (let step = 0; step <= 16; step++) {
        const u = step / 16;
        const r = start * (reached / start) ** u;
        while (since < 0.24 && spreadAt(since, 0) * 1.35 < r) since += 0.0005;
        const bend = angle + 0.05 * Math.sin(u * 5 + index) * u;
        thrown.add(home + Math.cos(bend) * r, Math.sin(bend) * r * 0.87, 0.05 * wide * r ** 0.86 * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.08)) ** 0.8, blast + since);
      }
      thrown.lift();
    }

    const points = line.table(gl);
    const marks = dots.table(gl);
    const debris = thrown.table(gl);
    const scar = cut.table(gl);
    const rows = sheet.table(gl);

    return {
      from: silence,
      draw: (now, layout) => {
        const shape = layout.tall ? 1 : 0;
        const since = now - blast;
        const u = since < 0 ? 0 : 1 - (1 - Math.min(1, since / 0.26)) ** 3;
        const zoom = zoomAt(since, shape);
        const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius, turn: mix(0.16, 0.3, u), lean: mix(0.03, 0.08, u) });
        const thick = thickness(zoom);
        const shared = { view, size: stage.size, now, grain: stage.grain.texture };
        stage.begin();
        if (since >= 0) stage.trace.draw({ ...shared, points: rows, first: 0, last: sheet.count, line: { width: 1.7 * thick, swing: 1, press: 0.25, shade: 1 } });
        stage.trace.draw({ ...shared, points: scar, first: 0, last: cut.upTo(now), line: { width: 5.2, press: 0.16, shade: 1 }, tapered: true, seed: 5.3 });
        stage.trace.draw({ ...shared, points: marks, first: 0, last: dots.count, line: { width: 1.5 * thick, press: 0.2, shade: 1 }, tapered: true, seed: 3.1 });
        stage.trace.draw({ ...shared, points, first: 0, last: line.upTo(now), line: { width: mix(1.25, 2.6, u) * thick, swing: 1, press: 0.24, shade: 1 }, soft: 6, liveSince: now - 0.02 });
        if (since >= 0 && since < 0.4) stage.trace.draw({ ...shared, points: debris, first: 0, last: thrown.count, line: { width: 1, press: 0.42, shade: 1, fade: 0.045, thin: 0 }, tapered: true, seed: 7.7 });
        const front = since < 0 || since > 0.24 ? undefined : { x: home, y: 0, radius: spreadAt(since, shape), soft: 40 / (zoom * LENS) };
        const jolt = since < 0 ? 0 : Math.exp(-since * 9) * Math.cos(since * 95);
        stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: since > 0.24 ? 1 : 0, gain: gainOf(zoom), front, needle: { angle: 0.13 + jolt * 0.05, scale: needleSize(layout, zoom), lift: 0, show: 1, flex: [jolt * 60, jolt * 90] }, lamp: LAMP });
      },
    };
  };

  const shots: Shot[] = [
    rolled(from, far, { radius: RADIUS, zoom: [0.45, 0.43], turn: 0.6, lean: 0.11, soft: 14, width: 1.7, older: 1.5, label: true }),
    rolled(at(2), far, { radius: RADIUS, zoom: [0.6, 0.56], before: [0.45, 0.43], turn: 0.6, lean: 0.11, soft: 14, width: 1.7, older: 1.5 }),
    rolled(at(4), middle, { radius: 1400, zoom: [1.1, 1], turn: 0.34, lean: 0.07, soft: 10, width: 1.7, older: 1.5 }),
    rolled(at(6), middle, { radius: 1400, zoom: [1.45, 1.3], before: [1.1, 1], turn: 0.34, lean: 0.07, soft: 10, width: 1.7, older: 1.5 }),
    rolled(at(8), near, { radius: 1300, zoom: [2.3, 2], turn: 0.28, lean: 0.05, soft: 7, width: 1.5, older: 1.3 }),
    rolled(at(10), near, { radius: 1300, zoom: [3, 2.6], before: [2.3, 2], turn: 0.28, lean: 0.05, soft: 7, width: 1.5, older: 1.3 }),
    rolled(at(12), close, { radius: 1300, zoom: [4.4, 3.6], turn: 0.2, lean: 0.04, soft: 5, width: 1.4, older: 1.2 }),
    rolled(at(13), close, { radius: 1300, zoom: [5.6, 4.6], before: [4.4, 3.6], turn: 0.2, lean: 0.04, soft: 5, width: 1.4, older: 1.2 }),
    rolled(at(14), tight, { radius: 1300, zoom: [8.4, 6.6], turn: 0.16, lean: 0.03, soft: 4, width: 1.35, older: 1.1 }),
    ending(),
  ];
  return { from, to, draw: (now, layout) => shots.findLast((shot) => now >= shot.from - 1e-4)!.draw(now, layout) };
};
