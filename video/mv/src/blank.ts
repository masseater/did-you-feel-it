import { Track } from "../stage/src/track.ts";
import { drumView, gainOf, needleSize, type Kit, type Scene } from "./frame.ts";
import { groundTrace } from "./ink.ts";
import { Walker } from "./walker.ts";

export const blank = (name: string) => ({ song, moves, stage }: Kit): Scene => {
  const { from, to } = song.section(name);
  const pace = new Walker(song, moves).pace;
  const track = new Track(from, to + 0.4, () => pace);
  const line = groundTrace(track, song);
  const points = line.table(stage.gl);
  return {
    from,
    to,
    draw: (now, layout) => {
      const view = drumView(layout, [track.x(now), track.y(now)], { zoom: 0.8, radius: 1300, turn: 0.5 });
      const shared = { view, size: stage.size, now, grain: stage.grain.texture };
      stage.begin();
      stage.trace.draw({ ...shared, points, first: 0, last: line.upTo(now), line: { width: 2, swing: 27, press: 0.32, shade: 1 }, soft: 34 });
      stage.finish(view, { bottom: -500, top: 900, soft: 34, ash: 0, gain: gainOf(0.8), needle: { angle: 0.13, scale: needleSize(layout, 0.8), lift: 0, show: 1 } });
    },
  };
};
