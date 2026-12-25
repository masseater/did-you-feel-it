import { LEAD } from "./lead.ts";

type Deck = {
  time: () => number;
  moving: () => boolean;
  play: () => Promise<void>;
  halt: () => void;
  seek: (sec: number) => void;
  rewind: () => void;
  mute: (on: boolean) => void;
};

const TYPE = "audio/mpeg";

const tape = (url: string, changed: () => void) =>
  new Promise<Deck>((done, fail) => {
    const audio = new Audio();
    const source = document.createElement("source");
    audio.preload = "auto";
    source.type = TYPE;
    source.src = url;
    source.addEventListener("error", () => fail(new Error("tape")));
    audio.append(source);
    for (const name of ["play", "playing", "pause", "waiting", "seeked", "ended"]) audio.addEventListener(name, changed);
    const deck: Deck = {
      time: () => audio.currentTime,
      moving: () => !audio.paused && !audio.ended,
      play: () => audio.play(),
      halt: () => audio.pause(),
      seek: (sec) => {
        audio.currentTime = sec;
      },
      rewind: () => {
        audio.pause();
        audio.load();
      },
      mute: (on) => {
        audio.muted = on;
      },
    };
    audio.addEventListener("loadedmetadata", () => done(deck), { once: true });
    setTimeout(() => done(deck), 1500);
    audio.load();
  });

const pressed = async (bytes: ArrayBuffer, changed: () => void): Promise<Deck> => {
  const context = new AudioContext({ latencyHint: "playback" });
  const buffer = await context.decodeAudioData(bytes);
  const gain = context.createGain();
  gain.connect(context.destination);
  let from = 0;
  let since = 0;
  let voice: AudioBufferSourceNode | undefined;
  const late = () => context.outputLatency || context.baseLatency || 0;
  const time = () => (voice ? Math.min(buffer.duration, Math.max(from, from + context.currentTime - since - late())) : from);
  const halt = () => {
    if (!voice) return;
    from = time();
    voice.onended = null;
    voice.stop();
    voice = undefined;
    changed();
  };
  const start = () => {
    voice = context.createBufferSource();
    voice.buffer = buffer;
    voice.connect(gain);
    voice.onended = halt;
    since = context.currentTime;
    voice.start(0, from);
    changed();
  };
  return {
    time,
    moving: () => !!voice,
    play: async () => {
      await context.resume();
      if (!voice) start();
    },
    halt,
    seek: (sec) => {
      const on = !!voice;
      halt();
      from = sec;
      if (on) start();
    },
    rewind: () => {
      halt();
      from = 0;
    },
    mute: (on) => {
      gain.gain.value = on ? 0 : 1;
    },
  };
};

const silent = (changed: () => void): Deck => {
  let from = 0;
  let since: number | undefined;
  const time = () => from + (since === undefined ? 0 : (performance.now() - since) / 1000);
  const set = (sec: number, on: boolean) => {
    from = sec;
    since = on ? performance.now() : undefined;
    changed();
  };
  return { time, moving: () => since !== undefined, play: async () => set(time(), true), halt: () => set(time(), false), seek: (sec) => set(sec, since !== undefined), rewind: () => set(0, false), mute: () => {} };
};

const asText = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });

export class Sound {
  muted = false;
  silent = false;
  private deck!: Deck;
  private tries = 0;
  private readonly ways: Array<() => Promise<Deck>>;

  private constructor(parts: Uint8Array<ArrayBuffer>[], changed: () => void) {
    const blob = new Blob(parts, { type: TYPE });
    this.ways = [async () => tape(URL.createObjectURL(blob), changed), async () => tape(await asText(blob), changed), async () => pressed(await blob.arrayBuffer(), changed), async () => silent(changed)];
  }

  static async open(parts: Uint8Array<ArrayBuffer>[], changed: () => void) {
    const sound = new Sound(parts, changed);
    await sound.next();
    return sound;
  }

  private async next() {
    for (let way = this.ways.shift(); way; way = this.ways.shift()) {
      const deck = await way().catch(() => undefined);
      if (!deck) continue;
      this.deck = deck;
      this.silent = this.ways.length === 0;
      deck.mute(this.muted);
      return;
    }
  }

  get time() {
    return this.deck.time() - LEAD;
  }

  get moving() {
    return this.deck.moving();
  }

  async play() {
    try {
      await this.deck.play();
    } catch (error) {
      if ((error as Error).name !== "NotSupportedError" || this.ways.length === 0) throw error;
      const at = this.deck.time();
      await this.next();
      this.deck.seek(at);
      await this.deck.play();
    }
  }

  async revive() {
    const at = this.deck.time();
    if (this.tries++ % 2 === 0) this.deck.rewind();
    else await this.next();
    this.deck.seek(at);
    await this.deck.play();
  }

  halt() {
    this.deck.halt();
  }

  seek(sec: number) {
    this.deck.seek(sec + LEAD);
  }

  rewind() {
    if (this.deck.time() > 0) this.deck.rewind();
  }

  mute(on: boolean) {
    this.muted = on;
    this.deck.mute(on);
  }
}
