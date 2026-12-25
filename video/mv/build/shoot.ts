import { Film, SCENES } from "../src/film.ts";

type Job = { url: string; times: number[]; w: number; h: number };

const held = window as unknown as Record<string, unknown> & { song: string; clips: string };
const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer;
const film = new Film(document.createElement("canvas"), bytes(held.song), bytes(held.clips));
const { gl } = film.stage;
let warmed = "";

const opened = (socket: WebSocket) =>
  new Promise<void>((done, fail) => {
    socket.onopen = () => done();
    socket.onerror = () => fail(new Error("the page cannot reach the exporter"));
  });

Object.assign(held, {
  scenes: Object.keys(SCENES).map((name, index) => ({ name, from: film.scenes[index]!.from, to: film.scenes[index]!.to })),
  seconds: film.song.seconds,
  renderer: String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
  shoot: async ({ url, times, w, h }: Job) => {
    if (warmed !== w + "x" + h) film.warm(w, h);
    warmed = w + "x" + h;
    const socket = new WebSocket(url);
    await opened(socket);
    const picture = new Uint8Array(w * h * 4);
    for (const time of times) {
      film.draw(time, w, h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      socket.send(picture);
      while (socket.bufferedAmount > picture.length) await new Promise((done) => setTimeout(done, 1));
    }
    await new Promise<void>((done) => {
      socket.onclose = () => done();
      socket.close();
    });
    const error = gl.getError();
    if (error || gl.isContextLost()) throw new Error("WebGL error " + error);
  },
});
