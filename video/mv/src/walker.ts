import { holdCup, nod, plant, strike, clipOf, type Moves, type Pose } from "../stage/src/pose.ts";
import { SIZE } from "./frame.ts";
import type { Song } from "./song.ts";

export class Walker {
  readonly cycle: number;
  readonly pace: number;

  private readonly song: Song;
  private readonly moves: Moves;

  constructor(song: Song, moves: Moves) {
    this.song = song;
    this.moves = moves;
    this.cycle = song.step * 12;
    this.pace = (clipOf(moves, "walk").stride / this.cycle) * SIZE;
  }

  at(sec: number, options: { head?: number; cup?: boolean; ground?: (x: number) => number; ripple?: number } = {}): Pose {
    const { head = 0.1, cup = true, ground, ripple = this.song.wave(sec) } = options;
    const pose = strike(this.moves, "walk", sec / this.cycle + 0.1);
    if (ground) plant(pose, ground);
    if (cup) holdCup(pose, { ripple: ripple * 0.09, height: 1.05 + (ground ? ground(0) * 0.9 : 0) });
    return nod(pose, head);
  }
}
