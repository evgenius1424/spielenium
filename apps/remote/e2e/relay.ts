import { createSocket } from "node:dgram";
import { WebSocket, WebSocketServer } from "ws";

type NostrEvent = { kind: number; tags: string[][] };
type Filter = { kinds?: number[]; [tag: `#${string}`]: string[] | undefined };

const PORT = Number(process.env.RELAY_PORT ?? 7447);
const subscriptions = new Map<WebSocket, Map<string, Filter[]>>();

new WebSocketServer({ port: PORT, host: "127.0.0.1" }).on(
  "connection",
  (socket) => {
    subscriptions.set(socket, new Map());
    socket.on("close", () => subscriptions.delete(socket));
    socket.on("message", (raw) => {
      const [type, first, ...rest] = JSON.parse(raw.toString());
      if (type === "REQ") {
        subscriptions.get(socket)?.set(first, rest);
        socket.send(JSON.stringify(["EOSE", first]));
      }
      if (type === "CLOSE") subscriptions.get(socket)?.delete(first);
      if (type === "EVENT") publish(socket, first);
    });
  },
);

function publish(sender: WebSocket, event: NostrEvent & { id: string }): void {
  sender.send(JSON.stringify(["OK", event.id, true, ""]));
  for (const [socket, filters] of subscriptions) {
    for (const [id, list] of filters) {
      if (list.some((filter) => matches(event, filter))) {
        socket.send(JSON.stringify(["EVENT", id, event]));
      }
    }
  }
}

function matches(event: NostrEvent, filter: Filter): boolean {
  if (filter.kinds && !filter.kinds.includes(event.kind)) return false;
  return Object.entries(filter)
    .filter(([key]) => key.startsWith("#"))
    .every(([key, values]) =>
      event.tags.some(
        ([name, value]) =>
          name === key.slice(1) && (values as string[]).includes(value ?? ""),
      ),
    );
}

const stun = createSocket("udp4");
stun.on("message", (request, peer) => {
  if (
    request.length < 20 ||
    request.readUInt16BE() !== 1 ||
    request.readUInt32BE(4) !== 0x2112a442 ||
    peer.address !== "127.0.0.1"
  )
    return;
  const reply = Buffer.alloc(32);
  reply.writeUInt16BE(0x101);
  reply.writeUInt16BE(12, 2);
  request.copy(reply, 4, 4, 20);
  reply.writeUInt16BE(0x20, 20);
  reply.writeUInt16BE(8, 22);
  reply.writeUInt16BE(1, 24);
  reply.writeUInt16BE(peer.port ^ 0x2112, 26);
  reply.writeUInt32BE(0x7f000001 ^ 0x2112a442, 28);
  stun.send(reply, peer.port, peer.address);
});
stun.bind(PORT, "127.0.0.1");
