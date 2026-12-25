import { clamp } from "../../mv/stage/src/track.ts";
import { CAST, cues, expose, sheared, standing, stepped, type Desk, type Shot } from "../../trailer/src/rows.ts";
import type { Hit, Row, Score } from "../../trailer/src/score.ts";
import type { Spot } from "../../trailer/src/sheet.ts";

type Who = (typeof CAST)[number];
type Return = { asked: Hit[][]; shocks: Hit[]; chord: Hit; tones: Hit[] };

const APART = 1.3;
const NEAR = 3300;
const ROWS = 3;
const LATER = 0.55;
const BESIDE = 124;
const TREMOR = [1, -0.62, 0.36];
const TREMBLE = 0.085;
const WALKERS = new Set(["walker", "strider", "porter"]);

export const returnOf = (score: Score, row: Row): Return | undefined => {
  const asked: Hit[][] = [];
  for (const hit of score.hits(row, ["quotes"])) {
    const last = asked.at(-1);
    if (last && hit.sec - last[0]!.sec < APART) last.push(hit);
    else asked.push([hit]);
  }
  if (asked.length < CAST.length - 1) return undefined;
  const after = asked.at(-1)!.at(-1)!.sec + 0.1;
  const shocks = score.hits(row, ["aftershock"], { from: after });
  const chord = shocks.pop();
  if (!chord) return undefined;
  return { asked, shocks, chord, tones: score.hits(row, ["left"]) };
};

const settledOf = ({ shocks, tones }: Return) => {
  const roots = tones.filter((tone) => tone.sec < shocks[0]!.sec + 0.05).slice(0, CAST.length);
  const free = new Set(roots.keys());
  return tones
    .filter((tone) => tone.sec > shocks[0]!.sec + 0.05)
    .map((tone) => {
      const index = [...free].reduce((best, one) => (Math.abs(roots[one]!.midi - tone.midi) < Math.abs(roots[best]!.midi - tone.midi) ? one : best));
      free.delete(index);
      return { index, sec: tone.sec };
    });
};

export const returning = (desk: Desk, back: Return): Shot[] => {
  const { moves, path, row } = desk;
  const { asked, shocks, chord } = back;
  const flow: Desk = { ...desk, flowing: true };
  const first = shocks[0]!.sec;
  const places: Array<{ sec: number; at: Spot }> = [...asked.map((notes) => notes.at(-1)!.sec), first].map((sec) => ({ sec, at: path.spot(sec) }));
  const beside = (at: Spot, sec: number) => {
    const tip = path.spot(sec);
    return tip.line - at.line < ROWS && Math.abs(tip.x - at.x) < NEAR;
  };
  const stand = (who: Who, sec: number, from: number) => (WALKERS.has(who.name) && sec > from - 0.05 ? stepped(moves, who.name, path.far(sec)) : standing(moves, who, sec - from));

  const speaking = asked.flatMap((notes, index) => {
    const who = CAST[index]!;
    const from = notes[0]!.sec;
    const to = asked[index + 1]?.[0]!.sec ?? first;
    const said = new Set(notes.map(({ sec }) => sec));
    const list = cues({ ...flow, row: { ...row, from, drop: from, end: to } }, ["quotes", "kick", "snare"], { from: from - 0.01, to: to - 0.06, gap: 0.085, strong: ["kick", "snare"] });
    const thick = who.name === "strider" ? { bold: 11, thin: 7.5, body: 1, subs: 1 } : {};
    return list.flatMap((cue) => expose(flow, [cue], (sec) => stand(who, sec, from), cue.sec === notes.at(-1)!.sec ? { bold: 5.4, thin: 2.7, ...thick } : said.has(cue.sec) ? { bold: 3, thin: 1.6, shade: 0.72, subs: 1, ...thick } : thick));
  });

  const kept = places.flatMap(({ sec: from, at }, index) => {
    const who = CAST[index]!;
    const own = (index * 0.381 + 0.17) % 1;
    const lean = (sec: number, much: number) => () => {
      const { pose, ...rest } = standing(moves, who, 0);
      return { ...rest, pose: sheared(pose, much * Math.sin((own + (sec - from) * 0.31) * Math.PI * 2)) };
    };
    const swayed = asked
      .slice(index + 1)
      .map((notes) => notes[0]!.sec)
      .filter((sec) => beside(at, sec))
      .flatMap((sec) => expose(flow, [{ sec, strong: false }], lean(sec, 0.06), { still: at, bold: 1.2, thin: 0.9, body: 0, shade: 0.4, subs: 0 }));
    const shaken = shocks
      .filter(({ sec }) => sec >= from - 0.01 && beside(at, sec))
      .flatMap(({ sec, vel }) =>
        TREMOR.flatMap((much, turn) =>
          expose(
            flow,
            [{ sec: sec + turn * 0.085, strong: false }],
            () => {
              const { pose, ...rest } = standing(moves, who, 0);
              return { ...rest, pose: sheared(pose, TREMBLE * much * (0.5 + vel) * (own > 0.5 ? 1 : -1)) };
            },
            { still: at, bold: 2.8 - turn * 0.7, thin: 1.5 - turn * 0.25, body: 0, shade: clamp(0.45 + 0.55 * vel - turn * 0.16), subs: 0 },
          ),
        ),
      );
    return [...swayed, ...shaken];
  });

  const settled = settledOf(back).flatMap(({ index, sec }) => expose(flow, [{ sec, strong: true }], (at) => standing(moves, CAST[index]!, LATER + at - sec), { still: places[index]!.at, bold: 4.6, thin: 2.4, subs: 0 }));

  const pace = path.far(1) - path.far(0);
  const together = CAST.flatMap((who, index) => {
    const still = path.spot(chord.sec - (40 + (CAST.length - 1 - index) * BESIDE) / pace);
    return expose(flow, [{ sec: chord.sec, strong: true }], (at) => standing(moves, who, LATER + at - chord.sec), { still, bold: 5.4, thin: 2.8 });
  });
  return [...speaking, ...kept, ...settled, ...together];
};
