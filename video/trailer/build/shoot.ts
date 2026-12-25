import { Film } from "../src/film.ts";

type Job = { url: string; times: number[]; w: number; h: number };

const held = window as unknown as Record<string, unknown> & { score: string; clips: string };
const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer;
const film = new Film(document.createElement("canvas"), bytes(held.score), bytes(held.clips));
const { gl } = film.stage;

const opened = (socket: WebSocket) =>
  new Promise<void>((done, fail) => {
    socket.onopen = () => done();
    socket.onerror = () => fail(new Error("the page cannot reach the exporter"));
  });

Object.assign(held, {
  film,
  shoot: async ({ url, times, w, h }: Job) => {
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
