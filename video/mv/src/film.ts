import { readMoves } from "../stage/src/pose.ts";
import { Stage } from "../stage/src/stage.ts";
import { layoutOf, type Kit, type Scene } from "./frame.ts";
import { ash } from "./scenes/ash.ts";
import { column } from "./scenes/column.ts";
import { crowd } from "./scenes/crowd.ts";
import { fusion } from "./scenes/fusion.ts";
import { opening } from "./scenes/opening.ts";
import { record } from "./scenes/record.ts";
import { rest } from "./scenes/rest.ts";
import { settle } from "./scenes/settle.ts";
import { terrain } from "./scenes/terrain.ts";
import { Song } from "./song.ts";

export const SCENES = { opening, fusion, terrain, column, rest, record, ash, crowd, settle } satisfies Record<string, (kit: Kit) => Scene>;
export type SceneName = keyof typeof SCENES;

export class Film {
  readonly song: Song;
  readonly stage: Stage;
  readonly scenes: Scene[];

  constructor(canvas: HTMLCanvasElement, song: ArrayBuffer, clips: ArrayBuffer, only?: SceneName[]) {
    this.song = new Song(song);
    this.stage = new Stage(canvas);
    const kit: Kit = { song: this.song, moves: readMoves(clips), stage: this.stage };
    this.scenes = (only ?? (Object.keys(SCENES) as SceneName[])).map((name) => SCENES[name](kit));
  }

  warm(w: number, h: number) {
    for (const scene of this.scenes) scene.warm?.(layoutOf(w, h));
  }

  draw(now: number, w: number, h: number) {
    this.stage.resize(w, h);
    const scene = this.scenes.find((one) => now >= one.from - 1e-6 && now < one.to - 1e-6) ?? this.scenes.at(-1)!;
    scene.draw(now, layoutOf(w, h));
  }
}
