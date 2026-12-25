import { LEAD } from "./lead.ts";
import { fetched, held } from "./source.ts";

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
const LOUD = 0.05;
const RATE = 44100;

const tape = (url: string, changed: () => void, broken: () => void) =>
  new Promise<Deck>((done, fail) => {
    const audio = new Audio();
    const source = document.createElement("source");
    audio.preload = "auto";
    source.type = TYPE;
    source.src = url;
    source.addEventListener("error", () => fail(new Error("tape")));
    audio.append(source);
    for (const name of ["play", "playing", "pause", "waiting", "seeked", "ended"]) audio.addEventListener(name, changed);
    audio.addEventListener("error", broken);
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

const slipOf = async (blob: Blob, mark: number) => {
  const start = await blob.slice(0, 120000).arrayBuffer();
  const heard = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(start);
  const [left, right] = [heard.getChannelData(0), heard.getChannelData(1)];
  const slip = left.findIndex((value, index) => Math.abs(value + right[index]!) / 2 > LOUD) / heard.sampleRate - mark;
  return Math.abs(slip) < 0.1 ? slip : 0;
};

export class Sound {
  muted = false;
  silent = false;
  private deck!: Deck;
  private tries = 0;
  private lead = LEAD;

  private constructor(private readonly ways: Array<() => Promise<Deck>>) {}

  static async open(path: string, mark: number, told: (share: number) => void, changed: () => void) {
    const parts = await (path ? fetched(path, told) : held("song.mp3", told)).catch(() => []);
    const blob = new Blob(parts, { type: TYPE });
    const broken = () => void (sound.deck?.moving() && sound.revive().catch(() => {}));
    const direct = path ? [() => tape(path, changed, broken)] : [];
    const ways = blob.size ? [() => tape(URL.createObjectURL(blob), changed, broken), ...direct, async () => tape(await asText(blob), changed, broken), async () => pressed(await blob.arrayBuffer(), changed)] : direct;
    const sound: Sound = new Sound([...ways, async () => silent(changed)]);
    await sound.next();
    if (blob.size && mark) sound.lead += await slipOf(blob, mark).catch(() => 0);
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
    return this.deck.time() - this.lead;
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
    this.deck.seek(sec + this.lead);
  }

  rewind() {
    if (this.deck.time() > 0) this.deck.rewind();
  }

  mute(on: boolean) {
    this.muted = on;
    this.deck.mute(on);
  }
}
