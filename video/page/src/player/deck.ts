import { LEAD } from "../../../mv/src/player/lead.ts";
import { fetched } from "../../../mv/src/player/source.ts";
import { clamp } from "../../../mv/stage/src/track.ts";
import type { Voice } from "../../../trailer/src/player/transport.ts";

const TYPE = "audio/mpeg";
const HEAD = 120000;
const RATE = 44100;
const LOUD = 0.05;
const KEPT = 3;
const SOON = 0.6;
const NEAR = 0.02;
const ROUGH = 0.03;
const PASSES = 2;
const SETTLE = 200;
const HELD = 130;
const STEEP = 0.25;

type Told = { changed: () => void; passed: () => void; over: () => void; failed: () => void };
type Chain = { path: string; until: number; ready: boolean; on: boolean; taken: boolean; even: boolean };

const rest = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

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
  private audio = new Audio();
  private spare = new Audio();
  private readonly silence = quiet();
  private readonly whole = new Map<string, Promise<string>>();
  private readonly ready = new Map<string, string>();
  private chain?: Chain;
  private lead = LEAD;
  private late = 0.08;
  private timer?: ReturnType<typeof setTimeout>;
  private path = "";
  private waiting: number | undefined;
  private filling = false;
  private streams = false;
  private freed = false;
  private probed = Promise.resolve();

  constructor(private readonly told: Told) {
    for (const audio of [this.audio, this.spare]) {
      const mine = (act: () => void) => () => {
        if (audio === this.audio) act();
      };
      audio.preload = "auto";
      for (const name of ["play", "playing", "pause", "waiting"]) audio.addEventListener(name, mine(told.changed));
      audio.addEventListener("loadedmetadata", mine(() => this.land()));
      audio.addEventListener("timeupdate", () => {
        this.pump();
        if (audio === this.audio && !this.filling) told.passed();
      });
      audio.addEventListener("ended", mine(() => this.filling || told.over()));
      audio.addEventListener("error", () => (audio === this.audio ? this.broken() : this.unlink()));
      audio.addEventListener(
        "seeked",
        mine(() => {
          if (!this.filling) this.waiting = undefined;
          told.changed();
        }),
      );
    }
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
    this.unlink();
    this.free();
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

  follow(path: string, until: number) {
    if (this.chain?.path !== path) {
      const chain: Chain = { path, until, ready: false, on: false, taken: false, even: false };
      this.chain = chain;
      this.keep(path)
        .then((url) => {
          if (this.chain !== chain) return;
          this.spare.src = url;
          chain.ready = true;
        })
        .catch(() => {});
    }
  }

  take(path: string) {
    const { chain, audio, spare } = this;
    if (chain?.path !== path || !chain.ready || !(chain.on || this.moving)) return false;
    chain.taken = true;
    [this.audio, this.spare] = [spare, audio];
    this.path = path;
    this.waiting = undefined;
    return true;
  }

  pump() {
    const { chain, late, audio, spare } = this;
    if (!chain?.ready || chain.on) return;
    const [from, to] = chain.taken ? [spare, audio] : [audio, spare];
    const due = chain.until - from.currentTime - late;
    if (from.paused || due > SOON) return;
    const at = Math.max(0, -due);
    const moved = Math.abs(to.currentTime - at) > NEAR;
    if (moved) to.currentTime = at;
    if (due > 0.004) {
      this.timer ??= setTimeout(() => {
        this.timer = undefined;
        this.pump();
      }, due * 1000);
      return;
    }
    chain.on = true;
    to.play()
      .then(() => this.level(chain, from, to, !moved))
      .catch(() => {
        if (this.chain === chain) this.unlink();
      });
  }

  private async level(chain: Chain, from: HTMLAudioElement, to: HTMLAudioElement, learn: boolean) {
    const left = () => chain.until + this.lead - from.currentTime;
    const fit = (least: number) => this.chain === chain && !from.paused && !to.paused && left() > least;
    for (let pass = 0; pass < PASSES; pass++) {
      const asked = performance.now();
      await rest(SETTLE);
      const since = performance.now();
      if (since - asked > SETTLE + HELD || !fit(0.2)) break;
      const misses: number[] = [];
      do {
        misses.push(from.currentTime - chain.until - to.currentTime);
        await rest(6);
      } while (misses.length < 7 && performance.now() - since < 50);
      const miss = misses.sort((a, b) => a - b)[misses.length >> 1]!;
      const rough = Math.abs(miss) > ROUGH;
      if (learn && !pass) this.late = clamp(this.late + (rough ? miss : miss / 2), 0, 0.4);
      if (!rough || !fit(0.3)) break;
      const long = clamp(Math.abs(miss) / STEEP, 0.12, left() - 0.12);
      to.playbackRate = clamp(1 + miss / long, 0.5, 1.6);
      await rest(long * 1000);
      to.playbackRate = 1;
    }
    chain.even = true;
  }

  private unlink() {
    const { chain, spare } = this;
    this.chain = undefined;
    if (chain && !spare.paused) spare.pause();
  }

  private free() {
    if (this.freed) return;
    this.freed = true;
    const { spare } = this;
    spare.src = this.silence;
    spare.play().catch(() => {
      this.freed = false;
    });
  }

  keep(path: string) {
    const known = this.whole.get(path);
    if (known) return known;
    const made = fetched(path).then((parts) => {
      const url = URL.createObjectURL(new Blob(parts, { type: TYPE }));
      this.ready.set(path, url);
      for (const [old, kept] of [...this.ready].slice(0, -KEPT)) {
        if (old === this.path || old === this.chain?.path) continue;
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
    if (this.ready.has(path)) return this.told.failed();
    this.waiting = time;
    this.fill();
    this.keep(path)
      .then((url) => {
        if (path !== this.path || !this.filling) return undefined;
        this.put(url);
        return this.audio.play();
      })
      .catch(() => path === this.path && this.told.failed());
  }

  private get handing() {
    const { chain, spare } = this;
    return chain?.taken && !chain.even && !spare.paused ? chain : undefined;
  }

  get time() {
    const { waiting, handing, audio, spare, lead } = this;
    if (waiting !== undefined) return waiting;
    return handing ? spare.currentTime - lead - handing.until : audio.currentTime - lead;
  }

  get moving() {
    return !!this.handing || (!this.audio.paused && !this.audio.ended);
  }

  play() {
    return this.audio.play();
  }

  halt() {
    const { chain, time } = this;
    const { taken = false, even = false } = chain ?? {};
    this.audio.pause();
    this.spare.pause();
    if (!chain) return;
    if (!taken) chain.on = false;
    else if (!even) {
      this.chain = undefined;
      this.audio.currentTime = Math.max(0, this.lead + time);
    }
  }

  seek(sec: number) {
    const { chain, spare } = this;
    if (chain) spare.pause();
    if (chain?.taken) this.chain = undefined;
    else if (chain) chain.on = false;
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
    if (this.filling || this.handing || audio.readyState < 3 || audio.seeking) return;
    if (this.waiting !== undefined) {
      if (Math.abs(audio.currentTime - this.waiting - this.lead) > 4) this.land();
      else this.waiting = undefined;
      return;
    }
    this.waiting = time;
    this.put(this.ready.get(this.path) ?? this.path);
    await audio.play();
  }

  mute(on: boolean) {
    this.muted = this.audio.muted = this.spare.muted = on;
  }
}
