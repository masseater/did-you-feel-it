import { LEAD } from "../../../mv/src/player/lead.ts";
import { fetched } from "../../../mv/src/player/source.ts";
import type { Voice } from "../../../trailer/src/player/transport.ts";

const TYPE = "audio/mpeg";
const HEAD = 120000;
const RATE = 44100;
const LOUD = 0.05;
const KEPT = 3;

const quiet = () => {
  const [rate, count] = [8000, 1600];
  const bytes = new Uint8Array(44 + count).fill(128, 44);
  const view = new DataView(bytes.buffer);
  const text = (at: number, word: string) => [...word].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + count, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, count, true);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
};

const opening = async (answer: Response) => {
  const reader = answer.body!.getReader();
  const parts: Array<Uint8Array<ArrayBuffer>> = [];
  let size = 0;
  while (size < HEAD) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  return new Blob(parts).arrayBuffer();
};

const slipOf = async (bytes: ArrayBuffer, mark: number) => {
  const heard = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes);
  const [left, right] = [heard.getChannelData(0), heard.getChannelData(1)];
  const slip = left.findIndex((value, index) => Math.abs(value + right[index]!) / 2 > LOUD) / heard.sampleRate - mark;
  return Math.abs(slip) < 0.1 ? slip : 0;
};

export class Deck implements Voice {
  muted = false;
  private readonly audio = new Audio();
  private readonly silence = quiet();
  private readonly whole = new Map<string, Promise<string>>();
  private readonly ready = new Map<string, string>();
  private lead = LEAD;
  private path = "";
  private waiting: number | undefined;
  private filling = false;
  private streams = false;
  private probed = Promise.resolve();

  constructor(
    changed: () => void,
    over: () => void,
    private readonly failed: () => void,
  ) {
    const { audio } = this;
    audio.preload = "auto";
    for (const name of ["play", "playing", "pause", "waiting"]) audio.addEventListener(name, changed);
    audio.addEventListener("loadedmetadata", () => this.land());
    audio.addEventListener("seeked", () => {
      if (!this.filling) this.waiting = undefined;
      changed();
    });
    audio.addEventListener("ended", () => this.filling || over());
    audio.addEventListener("error", () => this.broken());
  }

  probe(path: string, mark: number) {
    this.probed = fetch(path, { headers: { Range: "bytes=0-" + (HEAD - 1) } })
      .then(async (answer) => {
        this.streams = answer.status === 206;
        this.lead += await slipOf(await opening(answer), mark);
      })
      .catch(() => {});
  }

  async open(path: string, at: number) {
    const { audio } = this;
    this.path = path;
    this.waiting = at;
    const url = this.ready.get(path) ?? (this.streams ? path : undefined);
    if (url) this.put(url);
    else {
      this.fill();
      await this.probed;
      const found = this.ready.get(path) ?? (this.streams ? path : await this.keep(path));
      if (path !== this.path || !this.filling) return;
      const on = !audio.paused;
      this.put(found);
      if (!on) return;
    }
    await audio.play();
  }

  keep(path: string) {
    const known = this.whole.get(path);
    if (known) return known;
    const made = fetched(path).then((parts) => {
      const url = URL.createObjectURL(new Blob(parts, { type: TYPE }));
      this.ready.set(path, url);
      for (const [old, kept] of [...this.ready].slice(0, -KEPT)) {
        if (old === this.path) continue;
        URL.revokeObjectURL(kept);
        this.ready.delete(old);
        this.whole.delete(old);
      }
      return url;
    });
    made.catch(() => this.whole.delete(path));
    this.whole.set(path, made);
    return made;
  }

  private fill() {
    const { audio } = this;
    this.filling = audio.loop = true;
    audio.src = this.silence;
    audio.play().catch(() => {});
  }

  private put(url: string) {
    this.filling = this.audio.loop = false;
    this.audio.src = url;
  }

  private land() {
    if (this.filling || this.waiting === undefined) return;
    const target = this.waiting + this.lead;
    if (target < 0.03) this.waiting = undefined;
    else this.audio.currentTime = target;
  }

  private broken() {
    const { path, time } = this;
    if (this.filling) return;
    if (this.ready.has(path)) return this.failed();
    this.waiting = time;
    this.fill();
    this.keep(path)
      .then((url) => {
        if (path !== this.path || !this.filling) return undefined;
        this.put(url);
        return this.audio.play();
      })
      .catch(() => path === this.path && this.failed());
  }

  get time() {
    return this.waiting ?? this.audio.currentTime - this.lead;
  }

  get moving() {
    return !this.audio.paused && !this.audio.ended;
  }

  play() {
    return this.audio.play();
  }

  halt() {
    this.audio.pause();
  }

  seek(sec: number) {
    if (this.filling || this.audio.readyState === 0) {
      this.waiting = sec;
      return;
    }
    this.waiting = undefined;
    this.audio.currentTime = Math.max(0, sec + this.lead);
  }

  rewind() {
    this.halt();
    this.seek(-LEAD);
  }

  async revive() {
    const { audio, time } = this;
    if (this.filling || audio.readyState < 3 || audio.seeking) return;
    this.waiting = time;
    this.put(this.ready.get(this.path) ?? this.path);
    await audio.play();
  }

  mute(on: boolean) {
    this.muted = this.audio.muted = on;
  }
}
