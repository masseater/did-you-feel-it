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
const SLOPE = 0.018;
const FLASH = [0.72, 0.2, 0.52, 0.012] as const;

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
    const squeeze = mix(1.35, 0.4, rate(at(14), silence, sec) ** 0.9);
    return hit.vel * (index % 2 ? 0.72 : 1) * squeeze * Math.sin(Math.PI * 2 * u ** 0.86) * (1 + 0.22 * Math.sin(Math.PI * 4 * u));
  };

  const roll = (options: { since: number; until: number; speed: (sec: number) => number; length: number; pitch: number; shake: (sec: number) => number; swing: number; tick?: number; rate?: number }) => {
    const { since, until, speed, length, pitch, shake, swing, tick = 0.3, rate: fine = 2400 } = options;
    const sway = (x: number) => pitch * 0.055 * (Math.sin((x / length) * 2.3 + 1) + 0.6 * Math.sin((x / length) * 5.1 + 4));
    const track = new Track(since, until, speed, (_, x) => sway(x) - SLOPE * x, { rate: fine });
    const trace = new Trace();
    for (let index = 0; index < track.count; index++) {
      const sec = since + index / track.rate;
      const mark = (sec / song.bar) % 1;
      const blip = mark < 0.012 ? tick * Math.sin((mark / 0.012) * Math.PI) : 0;
      const x = track.xs[index]!;
      trace.add(x, track.ys[index]!, swing * (shake(sec) + blip) + 0.5 * Math.sin(x * 0.021) + 0.35 * Math.sin(x * 0.057 + 2), sec);
    }
    const points = trace.table(gl);
    const place = (sec: number) => Math.max(0, Math.min(track.count, Math.round((sec - since) * track.rate)));
    const down = pitch - SLOPE * length;
    return {
      track,
      spot: (now: number): [number, number] => [track.x(now), track.y(now)],
      draw: (now: number, view: View, layout: Layout, line: { fresh: number[]; older: number; step?: number; soft: number; past?: number }) => {
        const px = (layout.unit * (layout.tall ? 1.12 : 1)) / (view.zoom * LENS);
        const [left, right] = span(view, layout);
        const rows = Math.ceil((layout.h - view.tip[1]) / (pitch * view.zoom * LENS)) + 3;
        for (let row = rows; row >= 0; row--) {
          const x = view.at[0] - row * length;
          if (x + right < track.xs[0]!) continue;
          const first = place(track.when(x + left));
          const last = row ? Math.min(place(now), place(track.when(x + right))) : place(now) + 1;
          stage.trace.draw({
            view: { ...view, at: [x, view.at[1] - row * down] },
            size: stage.size,
            now,
            grain: stage.grain.texture,
            points,
            first,
            last,
            step: line.step ?? 1,
            line: { width: (line.fresh[row] ?? line.older) * px, swing: 1, press: 0.3, shade: (row && line.past) || (row < line.fresh.length ? 1 : Math.max(0.5, 0.94 - 0.07 * (row - line.fresh.length))) },
            flat: row > 0 && line.past !== undefined,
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
    return hit ? hit.size * Math.exp(-(now - hit.sec) * 14) * Math.cos((now - hit.sec) * 90) : 0;
  };

  const loud = [...hearts, ...snares].filter((hit) => hit.sec > from - 0.01).sort((a, b) => a.sec - b.sec);
  const struck = (wave: number, sec: number, force: number) => {
    const hit = latest(loud, sec);
    const since = hit ? sec - hit.sec : 1;
    if (!hit || since > 0.16) return wave;
    return wave * (1 - 0.9 * Math.exp(-since * 34)) + force * 1.6 * hit.vel ** 0.6 * Math.exp(-since * 26) * Math.sin(since * Math.PI * 2 * 30);
  };

  const seismic = (speed: number, cycle: number, tremor: number, decay: number, jolt = 0) => {
    const sum = packets((speed / cycle) * CYCLE, decay);
    return (sec: number) => {
      const shaken = mix(0.8, 1.25, rate(at(1), at(5), sec)) * sum(sec);
      const wave = shaken / (1 + Math.abs(shaken) * 0.22) + tremor * song.tremor(sec);
      return jolt ? struck(wave, sec, jolt) : wave;
    };
  };
  const steady = (options: { first: number; until: number; back: number; speed: number; pitch: number; swing: number; shake: (sec: number) => number; tick?: number; rate?: number }) =>
    roll({ ...options, since: at(options.first - options.back), until: at(options.until) + 0.2, speed: () => options.speed, length: options.speed * song.bar });

  const RADIUS = 1400;
  const full = (RADIUS * Math.PI) / song.bar;
  const far = roll({
    since: at(-31),
    until: at(4) + 0.2,
    speed: (sec) => full * (sec < from ? 1 : mix(0.16, 1, smooth(from + 0.5 * song.bar, at(2), sec))),
    length: RADIUS * Math.PI,
    pitch: 86,
    swing: 42,
    rate: 1200,
    shake: seismic(full, 21, 1.3, 0.22),
  });
  const middle = steady({ first: 4, until: 8, back: 9, speed: 1380, pitch: 112, swing: 58, rate: 1200, shake: seismic(1380, 13, 1, 0.3, 0.7) });
  const near = steady({ first: 8, until: 12, back: 8, speed: 700, pitch: 78, swing: 62, shake: seismic(700, 10.5, 0.5, 0.42, 0.5) });
  const close = steady({ first: 12, until: 14, back: 6, speed: 360, pitch: 54, swing: 46, shake: seismic(360, 9, 0.12, 0.7, 1.1) });
  const tight = steady({ first: 14, until: 15, back: 4, speed: 172, pitch: 104, swing: 58, shake: single, tick: 0 });

  const label = new Trace();
  const start = far.track.x(from);
  note(label, scribble("Redoubt, 28 March 2009", 5), start - 880, far.track.y(from) + 880 * SLOPE - 168, 54, () => -1e6, SLOPE);
  const labelled = label.table(gl);

  const rolled = (since: number, source: typeof far, options: { radius: number; zoom: [number, number]; before?: [number, number]; turn: number; lean: number; soft: number; fresh: number[]; older: number; label?: boolean; step?: number; past?: number }): Shot => ({
    from: since,
    draw: (now, layout) => {
      const { radius, zoom, before, turn, lean, soft, fresh, older } = options;
      const shape = layout.tall ? 1 : 0;
      const u = 1 - (1 - rate(since, since + 0.12, now)) ** 3;
      const size = before ? glide(before[shape], zoom[shape], u) : zoom[shape];
      const view = drumView(layout, source.spot(now), { zoom: size, radius, turn, lean });
      stage.begin();
      if (options.label) stage.trace.draw({ view, size: stage.size, now, grain: stage.grain.texture, points: labelled, first: 0, last: label.count, line: { width: 5 / (size * LENS), press: 0.22, shade: 1 }, tapered: true, seed: 3.1 });
      source.draw(now, view, layout, { fresh, older, soft, step: options.step ?? 1, past: options.past });
      const jolt = whip(now);
      stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: 0, gain: gainOf(size), needle: { angle: 0.13, scale: needleSize(layout, size), lift: 0, show: 1, flex: [jolt * 24, jolt * 36] }, lamp: LAMP });
    },
  });

  const ending = (): Shot => {
    const zooms = [[7.4, 3.3], [4.6, 3]] as const;
    const GROWN = 6.6;
    const dice = (index: number, salt: number) => {
      const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
      return value - Math.floor(value);
    };
    const burst = (sec: number) => {
      const since = sec - blast;
      if (since < 0) return 0;
      const beat = Math.floor(since * 90);
      const spike = mix(dice(beat, 6), dice(beat + 1, 6), smooth(0, 1, since * 90 - beat));
      const surge = 0.32 + 0.68 * Math.abs(Math.sin(since * 34 + 1.2)) ** 1.4;
      return song.tremor(sec) * mix(110, 540, smooth(0, 0.04, since)) * surge * mix(0.6, 1.15, spike);
    };

    const scored = (size: number) => {
      const asked = question({ from: words[0]!, to: words[3]!, words: [words[1]!, words[2]!], scale: 8 * size, swing: 9 * size });
      const speed = (sec: number) => {
        if (sec < knock + 0.012) return 60 * size;
        if (sec < words[0]!) return (16 * size) / (words[0]! - knock - 0.012);
        return mix(50, 260, smooth(blast, blast + 0.1, sec)) * size;
      };
      const track = new Track(silence - 0.5, to + 0.1, speed, (sec) => (sec < blast ? asked.settle(sec) : 0), { rate: 2400, writings: [asked.writing] });
      const line = new Trace();
      for (let x = -520; x < 0; x += 2.6) line.add(x * size, (0.13 * Math.sin(x * 0.086) + 0.08 * Math.sin(x * 0.31)) * size, 0, -1e6);
      let open = true;
      let turned = 0;
      for (let index = 0; index < track.count; index++) {
        const sec = track.from + index / track.rate;
        if (sec < blast) turned = line.count;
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
      const scarred = track.x(knock);
      for (let step = 0; step <= 26; step++) {
        const s = 1 - (step / 26) * 1.5;
        cut.add(scarred + (Math.sin(s * 3) * 0.3 - s * s * 3.4) * size, s * 84 * size, 0.55 + 0.6 * (1 - Math.abs(s) ** 1.6) + 0.25 * s, knock + step * 0.0009);
      }
      return { size, track, line, turned, dots, cut, points: line.table(gl), marks: dots.table(gl), scar: cut.table(gl) };
    };
    const close = scored(1);
    const open = scored(GROWN);
    const home = open.track.x(blast);

    const FAR = 3090;
    const spreadAt = (since: number) => FAR * (Math.max(0, since + 0.004) / 0.2) ** 0.85;
    const reached = (away: number) => blast + Math.max(0, 0.2 * (away / FAR) ** (1 / 0.85) - 0.004);

    const sheet = new Trace();
    const lap = song.bar * 1.25;
    const LAPS = 32;
    const shake = packets((4900 / lap / 20) * CYCLE, 0.25);
    for (let row = LAPS - 1; row >= 0; row--) {
      for (let index = 0; index <= 2400; index++) {
        const u = index / 2400 - 0.5;
        const sec = Math.min(silence, silence + (u - row) * lap);
        const grown = mix(0.8, 1.9, rate(from, at(13), sec)) * smooth(silence, silence - 0.04, sec);
        const wave = sec < silence ? shake(sec) * (sec < at(14) ? 1 : 0.7) + 1.3 * song.tremor(sec) : 0;
        const x = u * 4900;
        const y = 300 + (row - u) * 76 + 5 * Math.sin(row * 7.1 + u * 2);
        sheet.add(home + x, y, 30 * grown * wave, reached(Math.hypot(x, y * 1.15) * 0.92));
      }
      sheet.lift();
    }
    const lapped = sheet.count / LAPS;

    const debris = new Trace();
    const spoken = ([x, y]: readonly [number, number, number]) => x > -920 && x < -80 && y > -74 && y < 140;
    for (let index = 0; index < 760; index++) {
      const since = 0.2 * ((index + 0.5) / 760) ** 1.1;
      const far = spreadAt(since) * mix(0.68, 1.12, dice(index, 2));
      const long = far * mix(0.16, 0.95, dice(index, 3) ** 1.7);
      const wide = Math.min(11, long * 0.035, far * mix(0.003, 0.012, dice(index, 4) ** 2.4));
      const angle = index * 2.39996 + dice(index, 1) * 0.6;
      const bend = (dice(index, 5) - 0.5) * 0.09;
      const dots = Array.from({ length: 9 }, (_, step) => {
        const u = step / 8;
        const r = far + long * (u - 0.4);
        const turn = angle + bend * u * u;
        return [Math.cos(turn) * r, Math.sin(turn) * r * 0.87, wide * Math.sin(Math.PI * u ** 0.7) ** 0.8] as const;
      });
      if (dots.some(spoken)) continue;
      for (const [x, y, width] of dots) debris.add(home + x, y, width, blast + Math.max(0, since - 0.014));
      debris.lift();
    }
    const rows = sheet.table(gl);
    const splinters = debris.table(gl);

    return {
      from: silence,
      draw: (now, layout) => {
        const [near, away] = zooms[layout.tall ? 1 : 0];
        const since = now - blast;
        const blown = since >= 0;
        const { size, track, line, turned, dots, cut, points, marks, scar } = blown ? open : close;
        const u = blown ? 1 - (1 - Math.min(1, since / 0.26)) ** 3 : 0;
        const apparent = glide(near, away, u);
        const zoom = apparent / size;
        const view = drumView(layout, [track.x(now), track.y(now)], { zoom, radius: 394 * size, turn: mix(0.16, 0.3, u), lean: mix(0.03, 0.08, u) });
        const thick = thickness(zoom);
        const shared = { view, size: stage.size, now, grain: stage.grain.texture };
        const live = { swing: 1, press: 0.24, shade: 1 };
        const drawn = line.upTo(now);
        stage.begin();
        if (blown) stage.trace.draw({ ...shared, points: rows, first: layout.tall ? 0 : lapped * 12, last: sheet.count, line: { ...live, width: 1.7 * thick } });
        stage.trace.draw({ ...shared, points: scar, first: 0, last: cut.upTo(now), line: { width: 5.2 * size, press: 0.16, shade: 1 }, tapered: true, seed: 5.3 });
        stage.trace.draw({ ...shared, points: marks, first: 0, last: dots.count, line: { width: 1.6 * size, press: 0.2, shade: 1 }, tapered: true, seed: 3.1 });
        if (blown) stage.trace.draw({ ...shared, points: splinters, first: 0, last: debris.count, line: { width: 1, press: 0.42, shade: 1, fade: 0.06, thin: 0.08 }, tapered: true, seed: 7.7 });
        stage.trace.draw({ ...shared, points, first: 0, last: Math.min(drawn, turned), line: { ...live, width: 1.5 * size }, soft: 6 * size, liveSince: now - 0.02 });
        if (blown) stage.trace.draw({ ...shared, points, first: turned, last: drawn, line: { ...live, width: 2.6 * thick }, soft: 6, liveSince: now - 0.02 });
        const front = blown && since < 0.28 ? { x: home, y: 0, radius: spreadAt(since), soft: 90 / (zoom * LENS) } : undefined;
        const jolt = blown ? Math.exp(-since * 9) * Math.cos(since * 95) : 0;
        const calm = smooth(0.1, 0.34, since);
        const lamp = LAMP.map((value, index) => (blown ? mix(FLASH[index]!, value, calm) : value)) as typeof LAMP;
        stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: smooth(0.18, 0.27, since), gain: gainOf(zoom), front, needle: { angle: 0.13 + jolt * 0.05, scale: needleSize(layout, apparent), lift: 0, show: 1, flex: [jolt * 60, jolt * 90] }, lamp });
      },
    };
  };

  const shots: Shot[] = [
    rolled(from, far, { radius: RADIUS, zoom: [0.45, 0.43], turn: 0.6, lean: 0.11, soft: 14, fresh: [7.8, 6.9, 6.1, 5.2], older: 1.8, label: true }),
    rolled(at(2), far, { radius: RADIUS, zoom: [0.6, 0.56], before: [0.45, 0.43], turn: 0.6, lean: 0.11, soft: 14, fresh: [7.2, 6.4, 5.6, 4.8], older: 2 }),
    rolled(at(4), middle, { radius: 1400, zoom: [1.1, 1], turn: 0.34, lean: 0.07, soft: 10, fresh: [4.8, 4.4, 4], older: 2.3, past: 0.62 }),
    rolled(at(6), middle, { radius: 1400, zoom: [1.45, 1.3], before: [1.1, 1], turn: 0.34, lean: 0.07, soft: 10, fresh: [5, 4.6, 4.2], older: 2.7, past: 0.52 }),
    rolled(at(8), near, { radius: 1300, zoom: [2.3, 2], turn: 0.28, lean: 0.05, soft: 7, fresh: [5.4, 5, 4.6], older: 3.4, past: 0.4 }),
    rolled(at(10), near, { radius: 1300, zoom: [3, 2.6], before: [2.3, 2], turn: 0.28, lean: 0.05, soft: 7, fresh: [6, 5.6, 5.2], older: 4.2, past: 0.3 }),
    rolled(at(12), close, { radius: 1300, zoom: [4.4, 3.6], turn: 0.2, lean: 0.04, soft: 5, fresh: [7.7, 7.2, 6.8], older: 5.8, past: 0.24 }),
    rolled(at(13), close, { radius: 1300, zoom: [5.6, 4.6], before: [4.4, 3.6], turn: 0.2, lean: 0.04, soft: 5, fresh: [9.6, 9, 8.4], older: 7.4, past: 0.2 }),
    rolled(at(14), tight, { radius: 1300, zoom: [8.4, 6.6], turn: 0.16, lean: 0.03, soft: 4, fresh: [14, 13, 12], older: 11, past: 0.2 }),
    ending(),
  ];
  return { from, to, draw: (now, layout) => shots.findLast((shot) => now >= shot.from - 1e-4)!.draw(now, layout) };
};
