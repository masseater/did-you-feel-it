import type { Moves } from "../../../mv/stage/src/pose.ts";
import { Score } from "../../../trailer/src/score.ts";
import type { Bench } from "../../../trailer/src/scroll.ts";
import { SongSheet } from "../song.ts";

export class Library {
  sheet?: SongSheet;
  line: number | undefined;
  private wanted: number | undefined;
  private making?: { line: number; steps: Generator<void, SongSheet> };
  private readonly read = new Map<number, Promise<ArrayBuffer>>();

  constructor(
    private readonly bench: Bench,
    private readonly moves: Moves,
    private readonly paths: string[],
    private readonly told: () => void,
  ) {}

  get busy() {
    return !!this.making;
  }

  fetch(line: number) {
    const known = this.read.get(line);
    if (known) return known;
    const made = fetch(this.paths[line]!)
      .then((answer) => (answer.ok ? (answer.json() as Promise<{ data: string }>) : Promise.reject(new Error(this.paths[line] + " " + answer.status))))
      .then(({ data }) => Uint8Array.from(atob(data), (char) => char.charCodeAt(0)).buffer);
    made.catch(() => this.read.delete(line));
    this.read.set(line, made);
    return made;
  }

  async want(line: number) {
    this.wanted = line;
    if (this.line === line || this.making?.line === line) return;
    this.making = undefined;
    const data = await this.fetch(line);
    if (this.wanted !== line || this.line === line || this.making) return;
    this.making = { line, steps: SongSheet.build(this.bench, new Score(data), this.moves, line) };
    this.told();
  }

  work(ms: number) {
    const { making } = this;
    if (!making) return;
    const until = performance.now() + ms;
    do {
      const step = making.steps.next();
      if (!step.done) continue;
      this.sheet?.scroll.drop();
      this.sheet = step.value;
      this.line = making.line;
      this.making = undefined;
      return;
    } while (performance.now() < until);
  }
}
