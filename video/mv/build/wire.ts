import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex, Writable } from "node:stream";

const KEY = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const CLOSE = 8;

type Order = { into: Writable; done: (bytes: number) => void; fail: (error: Error) => void };

const unmask = (chunk: Buffer, mask: Buffer, passed: number) => {
  const bytes = new Uint8Array(new ArrayBuffer((chunk.length + 3) & ~3), 0, chunk.length);
  bytes.set(chunk);
  const turned = Uint8Array.from({ length: 4 }, (_, index) => mask[(passed + index) & 3]!);
  const word = new Uint32Array(turned.buffer)[0]!;
  const words = new Uint32Array(bytes.buffer);
  for (let index = 0; index < words.length; index++) words[index]! ^= word;
  return bytes;
};

const listen = (socket: Duplex, first: Buffer, { into, done, fail }: Order) => {
  let rest = first;
  let left = 0;
  let passed = 0;
  let total = 0;
  let mask = Buffer.alloc(4);
  const finish = () => {
    socket.end();
    done(total);
  };
  const read = (chunk: Buffer) => {
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    while (rest.length) {
      if (left > 0) {
        const part = rest.subarray(0, left);
        rest = rest.subarray(part.length);
        const room = into.write(unmask(part, mask, passed));
        passed += part.length;
        left -= part.length;
        total += part.length;
        if (!room) {
          socket.pause();
          into.once("drain", () => socket.resume());
        }
        continue;
      }
      if (rest.length < 2) return;
      const short = rest[1]! & 127;
      const extra = short === 126 ? 2 : short === 127 ? 8 : 0;
      if (rest.length < 6 + extra) return;
      if ((rest[0]! & 15) === CLOSE) return finish();
      left = extra === 2 ? rest.readUInt16BE(2) : extra === 8 ? Number(rest.readBigUInt64BE(2)) : short;
      mask = Buffer.from(rest.subarray(2 + extra, 6 + extra));
      passed = 0;
      rest = rest.subarray(6 + extra);
    }
  };
  socket.on("data", read);
  socket.on("error", fail);
  socket.on("close", () => fail(new Error("the page closed its connection")));
  if (first.length) read(Buffer.alloc(0));
};

export const openWire = async () => {
  const orders = new Map<string, Order>();
  const server = createServer((_, response) => response.writeHead(404).end());
  server.on("upgrade", (request, socket, first) => {
    const order = orders.get(request.url!.slice(1));
    if (!order) return void socket.destroy();
    orders.delete(request.url!.slice(1));
    const accept = createHash("sha1").update(request.headers["sec-websocket-key"] + KEY).digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
    listen(socket, first, order);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    url: "ws://127.0.0.1:" + (server.address() as AddressInfo).port + "/",
    into: (name: string, into: Writable) => new Promise<number>((done, fail) => orders.set(name, { into, done, fail })),
    close: () => server.close(),
  };
};
