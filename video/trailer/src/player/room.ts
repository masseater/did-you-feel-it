import type { Area } from "./player.ts";

export const find = <Kind extends Element>(name: string) => document.querySelector<Kind>(name)!;

export const measure = (room: HTMLElement): Area => {
  const edge = getComputedStyle(room);
  const inset = (side: "Left" | "Right" | "Top" | "Bottom") => parseFloat(edge[("padding" + side) as "paddingLeft"]) || 0;
  return { wide: Math.max(2, room.clientWidth), high: Math.max(2, room.clientHeight), safe: { left: inset("Left"), right: inset("Right"), top: inset("Top"), bottom: inset("Bottom") } };
};

export const keepAwake = (going: () => boolean) => {
  const { featurePolicy } = document as Document & { featurePolicy?: { allowsFeature: (name: string) => boolean } };
  const may = featurePolicy?.allowsFeature("screen-wake-lock") ?? true;
  let lock: WakeLockSentinel | undefined;
  let wanted = false;
  return async () => {
    const on = going() && !document.hidden;
    if (!may || on === wanted) return;
    wanted = on;
    try {
      if (on) lock = await navigator.wakeLock.request("screen");
      else await lock?.release();
    } catch {}
  };
};

export type Told = { title: string; artist: string; album: string };

export const media = (told: Told, acts: Partial<Record<MediaSessionAction, MediaSessionActionHandler>>) => {
  if (!("mediaSession" in navigator)) return;
  const session = navigator.mediaSession;
  session.metadata = new MediaMetadata(told);
  for (const [name, act] of Object.entries(acts)) {
    try {
      session.setActionHandler(name as MediaSessionAction, act);
    } catch {}
  }
};

export const fullscreen = () => {
  if (!document.fullscreenEnabled) return;
  try {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" });
    done?.catch(() => {});
  } catch {}
};

export const spell = (sec: number) => Math.floor(sec / 60) + "分" + Math.floor(sec % 60) + "秒";
