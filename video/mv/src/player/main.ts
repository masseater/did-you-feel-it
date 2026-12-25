import { clamp, mix, smooth } from "../../stage/src/track.ts";
import { layoutOf } from "../frame.ts";
import { Clock } from "./clock.ts";
import { LEAD } from "./lead.ts";
import { DIVE, NAMES, Picture } from "./picture.ts";
import { Sharp } from "./sharp.ts";
import { STRIP, type Box } from "./sheet.ts";
import { Sound } from "./sound.ts";
import { read } from "./source.ts";
import { ALBUM, MAKER, MOTION, QUAKES, TITLE } from "./words.ts";

const REST = 1;
const HOVER = 0.7;
const FRAME = 1 / 60;
const WRITE = 1.4;
const STAY = 2.5;
const HOLD = 2.6;
const PULL = 1.8;
const REACH = 44;
const QUIVER = 1.4;
const SETTLE = 0.2;

const find = <Kind extends Element>(name: string) => document.querySelector<Kind>(name)!;
const room = find<HTMLElement>("main");
const canvas = find<HTMLCanvasElement>("canvas");
const go = find<HTMLButtonElement>("#go");
const seek = find<HTMLInputElement>("#seek");
const words = find<HTMLButtonElement>("#words");
const note = find<HTMLElement>("#note");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const clock = new Clock();
const sharp = new Sharp();
const near = { go: 0, turn: 0 };
const over = { go: false, turn: false };
const slide = { from: 0, to: 0, since: -9 };
const beats: number[] = [];

let picture: Picture | undefined;
let sound: Sound | undefined;
let stand: "title" | "film" | "close" = "title";
let progress = 0;
let written = 0;
let eager = false;
let lost = false;
let now = -LEAD;
let at = 0;
let lift = 0;
let rise = 0;
let until = 0;
let ended = 0;
let trembled = -9;
let again = false;
let pointer: number | undefined;
let drag: { resume: boolean } | undefined;
let arranged = "";
let asked = 0;
let last = 0;
let painted = 0;
let every = 1;
let turn = 0;
let nap = 0;
let still = 0;
let share = 1;
let stuck = { time: 0, since: 0 };

const say = (text: string) => (note.textContent = text);
const second = () => performance.now() / 1000;
const ease = (value: number, goal: number, gap: number, time: number) => {
  const next = goal + (value - goal) * Math.exp(-gap / time);
  return Math.abs(next - goal) < 0.003 ? goal : next;
};

const ask = () => {
  if (!asked) asked = requestAnimationFrame(frame);
};
const askIn = (sec: number) => {
  clearTimeout(nap);
  nap = window.setTimeout(ask, sec * 1000);
};

const watch = (gap: number) => {
  if (gap < 0.003 || gap > 0.1) return;
  beats.push(gap);
  if (beats.length > 50) beats.shift();
  if (beats.length < 12) return;
  const refresh = [...beats].sort((a, b) => a - b)[Math.floor(beats.length * 0.2)]!;
  every = Math.max(1, Math.round(1 / refresh / 60 - 0.2));
  sharp.aim(clamp(refresh * every, 1 / 60, 0.0205));
};

const frame = (stamp: number) => {
  asked = 0;
  const real = stamp / 1000;
  watch(real - last);
  last = real;
  if (!picture || lost) return;
  turn = (turn + 1) % every;
  if (turn > 0) return ask();
  ask();
  if (paint(real)) return;
  cancelAnimationFrame(asked);
  asked = 0;
};

const paint = (real: number, crisp = false) => {
  clearTimeout(still);
  if (!picture || lost || (stand !== "title" && picture.film.scenes.length < NAMES.length)) return false;
  const gap = Math.max(0, real - painted);
  painted = Math.max(painted, real);
  share = crisp ? 1 : sharp.scale;
  const busy = stand === "title" ? title(picture, real, Math.min(gap, 0.1)) : stand === "film" ? film(picture, real, gap) : close(picture, real, Math.min(gap, 0.1));
  arrange(picture);
  if (!busy && !crisp && sharp.level > 0) still = window.setTimeout(() => !asked && paint(second(), true), SETTLE * 1000);
  return busy;
};

const focus = () => {
  const element = document.activeElement;
  if (!element?.matches(":focus-visible")) return undefined;
  return element === go ? "go" : element === words ? "turn" : element === seek ? "seek" : undefined;
};

const warm = (gap: number) => {
  near.go = ease(near.go, over.go ? 1 : 0, gap, 0.07);
  near.turn = ease(near.turn, over.turn ? 1 : 0, gap, 0.07);
  return near.go !== (over.go ? 1 : 0) || near.turn !== (over.turn ? 1 : 0);
};

const tremor = (since: number): [number, number] => {
  if (since < 0 || since > QUIVER) return [0, 0];
  const value = Math.exp(-since * 4) * Math.sin(since * Math.PI * 2 * 9);
  return [value * 9, value * 7];
};

const title = (picture: Picture, real: number, gap: number) => {
  written = Math.min(progress, written + Math.min(gap, 0.034) / (calm.matches ? 0.2 : WRITE));
  const ready = written >= 1;
  lift = ease(lift, ready ? REST : 0, gap, 0.13);
  const u = calm.matches ? 1 : clamp((real - slide.since) / 1.5);
  at = ready ? mix(slide.from, slide.to, smooth(0, 1, u)) : picture.sheet.left * (1 - written);
  const warming = warm(gap);
  const shaken = real - trembled;
  picture.paper(picture.layout(share), { at, written, dive: 0, lift, flex: tremor(shaken), played: false, alone: false, near, focus: focus() === "turn" ? "turn" : focus() === "go" ? "go" : undefined });
  if (ready && eager && lift === REST) {
    eager = false;
    start();
    return true;
  }
  if (!ready || lift !== REST || u < 1 || warming || (shaken >= 0 && shaken < QUIVER)) return true;
  if (calm.matches || sharp.level > 0) return false;
  if (shaken > 0) trembled = real + 2.5 + ((real * 7.3) % 1) * 4;
  askIn(trembled - real);
  return false;
};

const lead = (picture: Picture) => {
  const u = clamp((now + LEAD) / LEAD);
  const cut = calm.matches && u < 1;
  picture.paper(picture.layout(share), {
    at: cut ? slide.to : slide.to + DIVE * (3 * u * u - 2 * u ** 3) + picture.speed * LEAD * (u ** 3 - u * u),
    written: 1,
    dive: cut ? 0 : smooth(0.06, 1, u),
    lift: REST * (1 - clamp((u - 0.42) / 0.58) ** 2.4),
    played: false,
    alone: again,
    near,
  });
};

const film = (picture: Picture, real: number, gap: number) => {
  if (!sound) return false;
  const { song } = picture.film;
  const before = now;
  const going = sound.moving && !drag;
  if (going) {
    now = clock.read(sound.time, second(), real + FRAME);
    if (sharp.tick(gap, Math.floor(now / song.bar) !== Math.floor(before / song.bar))) arranged = "";
    revive(real);
  } else clock.rest(real + FRAME);
  if (Math.max(now, going || drag ? 0 : sound.time) >= song.seconds - 0.004) {
    finish(real);
    return close(picture, real, 0);
  }
  const step = Math.min(gap, 0.1);
  const warming = warm(step);
  const wanted = real < until || !going ? 1 : 0;
  rise = ease(rise, wanted, step, wanted ? 0.055 : 0.12);
  lift = now < 0 ? 0 : ease(lift, going ? 0 : HOVER, step, going ? 0.04 : 0.07);
  if (now < 0) lead(picture);
  else picture.play(picture.layout(share), now, lift);
  const at = focus();
  if (rise > 0) picture.cover(picture.layout(share), { rise: rise * rise * (3 - 2 * rise), now: Math.max(0, now), playing: going || !!drag?.resume, muted: sound.muted, near: near.go, pointer, focus: at === "go" || at === "seek" ? at : undefined });
  return going || warming || rise !== wanted || (now >= 0 && lift !== HOVER);
};

const revive = (real: number) => {
  if (!sound) return;
  if (sound.time !== stuck.time) stuck = { time: sound.time, since: real };
  else if (real - stuck.since > 3.5) {
    stuck.since = real;
    sound.revive().catch(() => {});
  }
};

const close = (picture: Picture, real: number, gap: number) => {
  const since = real - ended;
  const gone = clamp((since - HOLD) / (calm.matches ? 0.01 : PULL));
  const show = smooth(HOLD + PULL * 0.75, HOLD + PULL + 0.35, since);
  const warming = warm(gap);
  picture.close(picture.layout(share), picture.film.song.seconds - 0.004, gone, { lift: mix(3.2, REST, show), show, near, focus: focus() === "go" ? "go" : undefined });
  if (since < HOLD) {
    askIn(HOLD - since);
    return false;
  }
  return since < HOLD + PULL + 0.4 || warming;
};

const finish = (real: number) => {
  stand = "close";
  ended = real;
  rise = until = 0;
  over.go = over.turn = false;
  drag = pointer = undefined;
  awake(false);
  window.setTimeout(() => stand === "close" && sound?.rewind(), 1500);
  ask();
};

const failed = (error: Error) => {
  if (error.name === "AbortError") return;
  if (now < 0) stand = again ? "close" : "title";
  ask();
};

const start = () => {
  if (!sound || !picture || written < 1) {
    eager = true;
    return;
  }
  again = stand === "close";
  if (again) slide.to = STRIP;
  slide.from = slide.to;
  sound.rewind();
  stand = "film";
  now = -LEAD;
  rise = until = 0;
  over.go = over.turn = false;
  clock.jump(now, second());
  clock.hint(now, second());
  stuck = { time: now, since: second() };
  sound.play().catch(failed);
  if (sound.silent) {
    say("この環境では音を鳴らせないため、映像だけを流します。");
    window.setTimeout(() => say(""), 5000);
  }
  awake(true);
  ask();
};

const show = () => {
  until = second() + STAY;
  ask();
};

const toggle = () => {
  if (stand !== "film" || !sound) return start();
  if (sound.moving) sound.halt();
  else sound.play().catch(failed);
  awake(sound.moving);
  show();
};

const jump = (sec: number) => {
  if (!sound || !picture || stand === "title") return;
  const { seconds } = picture.film.song;
  const play = stand === "close";
  if (play) sound.rewind();
  stand = "film";
  now = clamp(sec, 0, seconds);
  clock.jump(now, second());
  if (now > seconds - 0.05) {
    sound.halt();
    return finish(second());
  }
  sound.seek(now);
  if (play) sound.play().catch(failed);
  show();
};

const turnPage = () => {
  if (stand !== "title" || written < 1) return;
  slide.from = at;
  slide.to = slide.to === 0 ? STRIP : 0;
  slide.since = second();
  over.turn = false;
  ask();
};

const mute = () => {
  if (!sound) return;
  sound.mute(!sound.muted);
  if (stand === "film") show();
};

const full = () => {
  const root = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else root.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
};

let lock: WakeLockSentinel | undefined;
const awake = async (on: boolean) => {
  try {
    if (!on) await lock?.release();
    lock = on ? await navigator.wakeLock.request("screen") : undefined;
  } catch {
    lock = undefined;
  }
};

const spell = (sec: number) => Math.floor(sec / 60) + "分" + Math.floor(sec % 60) + "秒";

const arrange = (picture: Picture) => {
  const { wide, high } = picture.area;
  const { song } = picture.film;
  const going = !!sound?.moving;
  const held = stand === "film" && rise > 0.4;
  const bar = Math.min(song.bars, Math.max(0, Math.floor(now / song.bar + 1e-3)));
  const key = [stand, wide, high, going, held, slide.to, written >= 1, stand === "film" ? bar : 0].join();
  if (key === arranged) return;
  arranged = key;
  const layout = layoutOf(wide, high);
  const put = (element: HTMLElement, box: Box, least = REACH) => {
    const [w, h] = [Math.max(least, box.wide), Math.max(least, box.high)];
    Object.assign(element.style, { left: box.x - w / 2 + "px", top: box.y - h / 2 + "px", width: w + "px", height: h + "px" });
  };
  const page = slide.to === 0 ? "title" : "credits";
  const { mark, song: line } = picture.bar;
  words.hidden = stand !== "title" || written < 1;
  seek.hidden = stand === "title";
  go.style.pointerEvents = stand === "film" && !held ? "none" : "";
  if (stand === "film" && going && !held) room.style.cursor = "none";
  if (stand === "film") {
    put(go, { x: mark.x + mark.wide / 2, y: high - mark.y, wide: mark.wide * 1.6, high: mark.high * 1.6 });
    put(seek, { x: line.x + line.wide / 2, y: high - line.y, wide: line.wide, high: line.high * 2 });
  } else {
    const box = picture.sheet.box(layout, page, "go");
    if (stand === "title" && page === "title") put(go, { x: wide / 2, y: high / 2, wide, high });
    else put(go, { ...box, wide: box.wide * 1.5, high: box.high * 1.5 });
    put(seek, picture.sheet.box(layout, "title", "song"));
    put(words, picture.sheet.box(layout, page, "turn"));
  }
  go.ariaLabel = stand === "title" ? (written < 1 ? "再生（準備中）" : "再生") : stand === "close" ? "もう一度再生" : going ? "一時停止" : "再生";
  words.ariaLabel = slide.to === 0 ? "クレジットを見る" : "タイトルに戻る";
  seek.max = String(song.bars);
  seek.value = String(stand === "close" ? song.bars : bar);
  seek.setAttribute("aria-valuetext", spell(stand === "close" ? song.seconds : Math.max(0, now)) + "、全体は" + spell(song.seconds));
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = stand === "film" ? (going ? "playing" : "paused") : "none";
};

const inside = (box: Box, x: number, y: number, more = 0) => Math.abs(x - box.x) < Math.max(REACH, box.wide) / 2 + more && Math.abs(y - box.y) < Math.max(REACH, box.high) / 2 + more;

const along = (x: number) => {
  const { song } = picture!.bar;
  return clamp((x - song.x) / song.wide);
};

const onLine = (x: number, y: number) => {
  const { bar, area } = picture!;
  return area.high - y < bar.top + 6 && x > bar.song.x - 14;
};

const aim = (event: PointerEvent) => {
  if (!picture) return;
  const { clientX: x, clientY: y, pointerType } = event;
  const { wide, high } = picture.area;
  const layout = layoutOf(wide, high);
  if (stand === "film") {
    const { mark } = picture.bar;
    over.go = pointerType === "mouse" && inside({ x: mark.x + mark.wide / 2, y: high - mark.y, wide: mark.wide, high: mark.high }, x, y);
    over.turn = false;
    pointer = pointerType === "mouse" && onLine(x, y) && !over.go ? along(x) : undefined;
    if (drag) scrub(x);
    if (pointerType === "mouse" || drag) show();
  } else {
    const page = slide.to === 0 ? "title" : "credits";
    over.turn = pointerType === "mouse" && stand === "title" && inside(picture.sheet.box(layout, page, "turn"), x, y);
    over.go = pointerType === "mouse" && !over.turn && inside(picture.sheet.box(layout, page, "go"), x, y, 12);
    ask();
  }
  const line = stand === "close" && inside(picture.sheet.box(layout, "title", "song"), x, y);
  const live = over.go || over.turn || line || (stand === "film" ? pointer !== undefined : stand === "title" && slide.to === 0);
  room.style.cursor = live ? "pointer" : "default";
};

const scrub = (x: number) => {
  now = along(x) * (picture!.film.song.seconds - 0.06);
  arranged = "";
  ask();
};

room.addEventListener("pointermove", aim);
room.addEventListener("pointerleave", () => {
  over.go = over.turn = false;
  pointer = undefined;
  ask();
});

room.addEventListener("pointerdown", (event) => {
  aim(event);
  if (!picture || !sound || event.button > 0 || event.target === go || event.target === words) return;
  const { clientX: x, clientY: y } = event;
  if (stand === "close") {
    const box = picture.sheet.box(layoutOf(picture.area.wide, picture.area.high), "title", "song");
    if (second() - ended < HOLD) ended = second() - HOLD;
    else if (inside(box, x, y)) jump(clamp((x - box.x) / box.wide + 0.5) * picture.film.song.seconds);
    return ask();
  }
  if (stand !== "film" || rise < 0.4 || !onLine(x, y)) return;
  drag = { resume: sound.moving };
  sound.halt();
  room.setPointerCapture(event.pointerId);
  scrub(x);
});

const drop = (event: PointerEvent) => {
  if (!picture || !sound || stand !== "film") return;
  if (drag) {
    const { resume } = drag;
    drag = undefined;
    if (event.pointerType !== "mouse") pointer = undefined;
    jump(now);
    if (resume && stand === "film") sound.play().catch(failed);
    return;
  }
  if (event.type !== "pointerup" || event.button > 0 || event.target === go) return;
  if (event.pointerType === "mouse") toggle();
  else if (rise > 0.4 && sound.moving) until = 0;
  else show();
};
room.addEventListener("pointerup", drop);
room.addEventListener("pointercancel", drop);
room.addEventListener("contextmenu", (event) => event.preventDefault());

go.addEventListener("click", toggle);
words.addEventListener("click", turnPage);
seek.addEventListener("input", () => jump(Number(seek.value) * picture!.film.song.bar));
for (const element of [go, words, seek])
  for (const name of ["focus", "blur"]) element.addEventListener(name, () => (stand === "film" && name === "focus" && element.matches(":focus-visible") ? show() : ask()));

const step = (bars: number) => jump(now + bars * picture!.film.song.bar);
const keys: Record<string, () => void> = {
  " ": toggle,
  enter: toggle,
  arrowleft: () => step(-1),
  arrowdown: () => step(-1),
  arrowright: () => step(1),
  arrowup: () => step(1),
  home: () => jump(0),
  end: () => jump(Infinity),
  escape: () => slide.to !== 0 && turnPage(),
  f: full,
  m: mute,
};

addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || !picture) return;
  const key = event.key.toLowerCase();
  if (event.target instanceof HTMLButtonElement && (key === " " || key === "enter")) return;
  const run = keys[key];
  if (!run) return stand === "film" && key === "tab" ? show() : undefined;
  if (event.repeat && !key.startsWith("arrow")) return;
  event.preventDefault();
  run();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (sound?.moving) awake(true);
  ask();
});

const fit = () => {
  const { clientWidth: wide, clientHeight: high } = room;
  if (!picture || wide < 2 || high < 2) return;
  const edge = getComputedStyle(room);
  picture.fit({ wide, high, safe: { left: parseFloat(edge.paddingLeft), right: parseFloat(edge.paddingRight), top: parseFloat(edge.paddingTop), bottom: parseFloat(edge.paddingBottom) } });
  Object.assign(canvas.style, { width: wide + "px", height: high + "px" });
  arranged = "";
  sharp.pause();
};

const media = () => {
  if (!("mediaSession" in navigator)) return;
  const session = navigator.mediaSession;
  session.metadata = new MediaMetadata({ title: TITLE, artist: MAKER, album: ALBUM });
  const acts: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
    ["play", () => (stand === "film" && sound?.moving ? undefined : toggle())],
    ["pause", () => (sound?.moving ? toggle() : undefined)],
    ["seekbackward", () => step(-4)],
    ["seekforward", () => step(4)],
    ["seekto", ({ seekTime = 0 }) => jump(seekTime - LEAD)],
  ];
  for (const [name, act] of acts) {
    try {
      session.setActionHandler(name, act);
    } catch {}
  }
};

const breathe = () => new Promise<void>((done) => {
  const timer = setTimeout(done, 150);
  requestAnimationFrame(() => {
    clearTimeout(timer);
    setTimeout(done);
  });
});

const raise = async (song: ArrayBuffer, clips: ArrayBuffer, told: (share: number) => void) => {
  const made = (picture = new Picture(canvas, song, clips));
  fit();
  paint(second());
  ask();
  for (const [index, name] of NAMES.entries()) {
    await breathe();
    if (made !== picture || lost) return false;
    made.build(name);
    if (index === 0) sharp.judge(made.probe(8, made.layout(sharp.scale)));
    told((index + 1) / NAMES.length);
    paint(second());
  }
  return true;
};

const load = async () => {
  const [[song], [clips]] = await Promise.all([read("song.bin", "data/song.bin"), read("clips.bin", "data/clips.bin")]);
  const parts = { film: 0, song: 0, deck: 0 };
  const told = (part: keyof typeof parts, share: number) => {
    parts[part] = share;
    progress = Math.min(1, parts.film * 0.62 + parts.song * 0.26 + parts.deck * 0.12);
    ask();
  };
  let timer = 0;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    if (sound?.moving) sound.halt();
    timer = window.setTimeout(() => say("描画が止まりました。ページを読み込み直してください。"), 6000);
  });
  canvas.addEventListener("webglcontextrestored", async () => {
    clearTimeout(timer);
    say("");
    lost = false;
    if (await raise(song!.buffer, clips!.buffer, (share) => told("film", Math.max(parts.film, share)))) ask();
  });
  new ResizeObserver(() => {
    fit();
    paint(second());
  }).observe(room);
  const voice = read("song.mp3", "dist/song.mp3", (share) => told("song", share)).then((bytes) => Sound.open(bytes, ask));
  await raise(song!.buffer, clips!.buffer, (share) => told("film", share));
  sound = await voice;
  told("song", 1);
  told("deck", 1);
  media();
};

find("#said").append(
  ...[`${TITLE} by ${MAKER}, from the album ${ALBUM}`, MOTION, QUAKES].map((text) => Object.assign(document.createElement("p"), { textContent: text })),
);
load().catch((error: Error) => {
  console.error(error);
  say(error.message === "webgl2" ? "このブラウザーでは WebGL2 を使えないため、映像を描けません。新しいブラウザーで開いてください。" : "読み込めませんでした。ページを読み込み直してください。");
});
