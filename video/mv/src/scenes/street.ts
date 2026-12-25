import { Cast } from "../../stage/src/cast.ts";
import { strideOf, type Name } from "../../stage/src/people.ts";
import { glide, smooth, Track } from "../../stage/src/track.ts";
import { drumView, LAMP, LIGHT, seen, SIZE, thickness, type Kit, type Layout } from "../frame.ts";
import { latest, needleOf } from "../needle.ts";
import { meshOf, passed, poseOf, press, recorded, ruled, shifted, shiver, sock, tones, wobble } from "./rings.ts";

type Passer = { name: Name; part: string; size: number; flip: 1 | -1; cycle: number; start: number; every: number; bold: number };
type Shot = { zoom: number; radius: number; turn: number; lanes: number[] };

const PACE = 464;
const LANE = 760;
const TITAN = 3.347;
const BEHIND = 800;

export const street = (kit: Kit) => {
  const { song, moves, stage } = kit;
  const { gl } = stage;
  const from = song.at(124);
  const drop = song.at(124, 4);
  const mid = song.at(132);
  const to = song.at(140);
  const halt = { from: song.at(127, 9), to: song.at(128) };
  const needle = needleOf(song);
  const snare = song.hits("snare", { from, to });
  const counter = song.hits("counter", { from: mid, to });
  const slip = { from: song.at(131, 1), full: song.at(131, 8), to: mid };
  const rolling = (sec: number) => (sec > halt.from - 0.05 && sec < halt.to ? Math.exp(-(sec - halt.from + 0.05) / 0.05) : 1);
  const track = new Track(from - 6, to + 0.3, (sec) => (sec < slip.to ? glide(PACE, 1500, smooth(slip.from, slip.full, sec)) : PACE) * rolling(sec));
  const clock = new Track(from - 6, to + 0.3, rolling);
  const sway = (sec: number) => (sec < halt.to ? wobble(sec - halt.from, 44) : 0);
  const roll = (sec: number) => track.x(sec) + sway(sec);
  const gone = (sec: number) => clock.x(sec) - clock.x(from);

  const tread = shiver(counter, { hz: 11, last: 0.13 });
  const line = recorded(track, (sec) => song.wave(sec) + (sec > mid ? tread(sec) * 3.4 : 0), { drift: sway, every: 2 });
  const points = line.table(gl);
  const rule = ruled(9000);
  const ruledPoints = rule.table(gl);

  const walker = new Cast();
  const own = (sec: number) => (gone(sec) * PACE) / (strideOf(moves, "walker") * SIZE) + 0.86;
  const walk = (sec: number, look: { bold: number; thin: number; body: number; fade: number }, until: number, lift = 0) =>
    press(walker, { pose: poseOf(moves, "walker", own(sec), { lift }), x: roll(sec) - 150, size: 1, birth: sec, until, look });
  walk(from, { bold: 8, thin: 2.6, body: 0.9, fade: 0.2 }, drop);
  const unravel = song.hits("unravel", { from, to });
  const loosen = song.hits("loosen", { from, to });
  const film = [
    ...tones(song.hits("bass", { from: drop, to })).map(({ sec, gap }) => ({ sec, gap })),
    ...unravel.map((hit, index) => ({ sec: hit.sec, gap: (unravel[index + 1]?.sec ?? loosen[0]!.sec) - hit.sec })),
  ].sort((a, b) => a.sec - b.sec);
  film.forEach(({ sec, gap }) => {
    const beat = snare.some((hit) => Math.abs(hit.sec - sec) < gap * 0.5);
    const open = smooth(0.034, 0.05, gap);
    walk(sec, { bold: beat ? 4.6 : 3.4, thin: sec > mid ? 0.1 : beat ? 2.2 : 1.05 + open * 0.8, body: sec > mid ? 0 : 0.78, fade: sec > mid ? 0.16 : 0.09 }, sec + gap);
  });
  loosen.forEach((hit, index) => walk(hit.sec, { bold: 4.8 - index * 0.4, thin: 3 - index * 0.32, body: 0.9, fade: 0.12 }, hit.sec + 0.05, index === 5 ? 0.18 : 0));

  const passers: Passer[] = [
    { name: "commuter", part: "ride", size: 1, flip: -1, cycle: 12, start: 420, every: 1450, bold: 2.6 },
    { name: "limper", part: "open", size: 0.94, flip: -1, cycle: 12, start: 980, every: 1700, bold: 2.6 },
    { name: "runner", part: "breaks", size: 0.95, flip: -1, cycle: 9, start: 2700, every: 4300, bold: 2.6 },
    { name: "elder", part: "ghost", size: 0.88, flip: -1, cycle: 13, start: -1130, every: 1700, bold: 2.6 },
    { name: "strider", part: "lead", size: 1.1, flip: 1, cycle: 14, start: -840, every: 2150, bold: 3 },
    { name: "stooped", part: "snare", size: 1.2, flip: 1, cycle: 18, start: -1500, every: 2400, bold: 3.4 },
    { name: "marcher", part: "kick", size: 1.3, flip: 1, cycle: 14, start: -420, every: 2050, bold: 3.6 },
    { name: "child", part: "ride", size: 0.62, flip: -1, cycle: 9, start: 700, every: 1900, bold: 2.4 },
    { name: "runner", part: "hat", size: 0.56, flip: 1, cycle: 11, start: -420, every: 2500, bold: 2.5 },
  ];
  const people = passers.map((passer) => {
    const cast = new Cast();
    const ends: number[] = [];
    const pace = (strideOf(moves, passer.name) / (song.step * passer.cycle)) * SIZE * passer.size;
    const hits = song.hits(passer.part, { from: drop, to });
    const beats = [...hits.map((hit) => hit.sec), ...snare.map((hit) => hit.sec)].sort((a, b) => a - b).filter((sec, index, all) => index === 0 || sec - all[index - 1]! > 0.01);
    beats.forEach((sec, index) => {
      const until = (beats[index + 1] ?? to + 1) - 0.004;
      const base = track.x(from) + passer.start + passer.flip * pace * gone(sec);
      const paper = track.x(sec);
      const [left, right] = sec < mid - 0.01 ? [-2400, 1450] : [-3900, 1900];
      for (let copy = Math.ceil((paper + left - base) / passer.every); copy <= Math.floor((paper + right - base) / passer.every); copy++) {
        press(cast, { pose: poseOf(moves, passer.name, gone(sec) / (song.step * passer.cycle) + copy * 0.37), x: base + copy * passer.every, size: passer.size, flip: passer.flip, birth: sec, until, look: { bold: passer.bold, thin: 0.1, body: 0, fade: 0.06 } });
        ends.push(until + 0.2);
      }
    });
    return { ...passer, cast, ends, hits, poses: cast.table(gl), mesh: meshOf(passer.name, 3), far: meshOf(passer.name, 1) };
  });

  const titan = new Cast();
  const stride = strideOf(moves, "stroller") * TITAN * SIZE;
  counter.forEach((note, index) => {
    const frames = Math.floor(note.long * 24);
    for (let frame = 0; frame <= frames; frame++) {
      const part = frame / frames;
      const sec = note.sec + part * note.long;
      const next = frame < frames ? sec + note.long / frames : (counter[index + 1]?.sec ?? to + 1);
      const lift = (index === 3 || index === 7 ? smooth(0.3, 0.9, part) : 0) * 0.3;
      press(titan, { pose: poseOf(moves, "stroller", 0.345 + (index + part) / 2, { lift }), x: track.x(mid) - BEHIND + (stride / 2) * (index + part), size: TITAN, birth: sec, until: next, look: { bold: 6.4, thin: frame === 0 ? 2.6 : 1.15, body: 0.8, fade: 0.1 } });
    }
  });
  const titanPoses = titan.table(gl);
  const titanMesh = meshOf("stroller", 6, { fine: 2 });
  const titanFar = meshOf("stroller", 1);
  const socks = [sock("Left"), sock("Right")] as const;
  const walkerPoses = walker.table(gl);
  const walkerMesh = meshOf("walker", 5);
  const walkerFar = meshOf("walker", 1);

  const shot = (now: number, { tall }: Layout): Shot => {
    const pick = (wide: number, high: number) => (tall ? high : wide);
    if (now < drop) return { zoom: pick(1.2, 1.35), radius: 4200, turn: 0.3, lanes: [0] };
    if (now < halt.to) return { zoom: pick(0.68, 0.5), radius: 4200, turn: 0.34, lanes: tall ? [2, 1, 0, -1] : [0] };
    if (now < song.at(131)) return { zoom: pick(1.52, 1.18), radius: 4200, turn: 0.3, lanes: tall ? [1, 0, -1] : [0] };
    if (now < mid) return { zoom: pick(1.02, 0.74), radius: 4200, turn: 0.3, lanes: tall ? [1, 0, -1] : [0] };
    if (now < song.at(136)) return { zoom: pick(0.35, 0.5), radius: 5200, turn: 0.34, lanes: tall ? [0, -1] : [0] };
    return { zoom: pick(0.74, 0.95), radius: 5200, turn: 0.3, lanes: tall ? [0, -1] : [0] };
  };

  return {
    from,
    draw: (now: number, layout: Layout) => {
      const { zoom, radius, turn, lanes } = shot(now, layout);
      const view = drumView(layout, [roll(now), 0], { zoom, radius, turn, lean: 0.05 });
      const thick = thickness(zoom);
      const shared = { size: stage.size, now, grain: stage.grain.texture };
      const beat = latest(snare, now);
      const snap = beat ? beat.vel * Math.exp(-(now - beat.sec) / 0.09) : 0;
      const past = track.when(track.x(now) - (layout.w / view.zoom) * 1.1);
      let count = 0;
      stage.begin();
      for (const lane of lanes) {
        const mine = shifted(view, 0, lane * LANE);
        stage.trace.draw({ ...shared, view: mine, points: ruledPoints, first: 0, last: lane === 0 ? 0 : rule.count, line: { width: 1.2 * thick, press: 0.3, shade: 1 } });
        stage.trace.draw({ ...shared, view: { ...mine, at: [0, mine.at[1]] }, points: ruledPoints, first: 0, last: rule.count, line: { width: 1.2 * thick, press: 0.3, shade: 1 } });
        stage.trace.draw({ ...shared, view: mine, points, first: passed(line.births, past), last: line.upTo(now), step: zoom < 0.6 ? 2 : 1, line: { width: 2.3 * thick, swing: 27, press: 0.3, shade: 1 }, soft: 30 });
        if (lane === 0 && now >= mid) {
          const beside = shifted(mine, layout.tall ? 380 : 0, 0);
          const which = seen(titan, now, beside, layout, { since: past, tall: 2400 });
          stage.cast.draw({ ...shared, view: beside, poses: titanPoses, mesh: titanFar, which: which.slice(0, -1), ink: { width: thick, veil: 0.9, press: 0.25 }, light: LIGHT });
          for (const mesh of [socks[0], titanMesh, socks[1]]) stage.cast.draw({ ...shared, view: beside, poses: titanPoses, mesh, which: which.slice(-1), ink: { width: thick, veil: 0.96, press: 0.2 }, light: LIGHT });
          count += which.length;
        }
        const drawn = (flip: number) =>
          people.forEach((row, index) => {
            if (row.flip !== flip) return;
            const slide = lane === 0 ? 0 : (((((lane * 0.618 + index * 0.37) % 1) + 1) % 1) - 0.5) * row.every;
            const placed = shifted(mine, slide, 0);
            const which = seen(row.cast, now, placed, layout, { from: passed(row.cast.births, now - 1.8), tall: SIZE * 2 * row.size }).filter((one) => row.ends[one]! > now);
            const hit = latest(row.hits, now);
            const pulse = Math.max(snap * 0.95, hit ? hit.vel * Math.exp(-(now - hit.sec) / 0.07) * 0.5 : 0);
            stage.cast.draw({ ...shared, view: placed, poses: row.poses, mesh: zoom < 0.6 ? row.far : row.mesh, which, ink: { width: thick * (1 + pulse), veil: 0.95, press: 0.3 }, light: LIGHT });
            count += which.length;
          });
        drawn(-1);
        if (lane === 0) {
          const which = seen(walker, now, mine, layout, { since: now < mid ? past : Math.max(mid - 0.01, now - 1) });
          stage.cast.draw({ ...shared, view: mine, poses: walkerPoses, mesh: walkerFar, which: which.slice(0, -1), ink: { width: thick, veil: 0.9, press: 0.3 }, light: LIGHT });
          stage.cast.draw({ ...shared, view: mine, poses: walkerPoses, mesh: walkerMesh, which: which.slice(-1), ink: { width: thick * (1 + snap * 0.6), veil: 0.95, press: 0.3 }, light: LIGHT });
          count += which.length;
        }
        drawn(1);
      }
      (globalThis as unknown as { people?: number }).people = count;
      stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: 1, needle: needle(now, layout, zoom), lamp: LAMP });
    },
  };
};
