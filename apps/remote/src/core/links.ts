import { joinRoom as joinMqtt } from "@trystero-p2p/mqtt";
import { joinRoom as joinNostr } from "@trystero-p2p/nostr";
import type {
  JoinRoomConfig,
  JsonValue,
  MessageAction,
  Room,
  TurnServerConfig,
} from "@trystero-p2p/nostr";

import { loadTurnServers } from "./ice";
import type { Link, LinkHandlers, Message } from "./types";

const APP_ID = "evgenius1424/spielenium-remote";
const MAX_RECEIVE_BYTES = 1024 ** 3;
const PING_TIMEOUT_MS = 2_500;
const REJOIN_COOLDOWN_MS = 6_000;

const NOSTR_RELAYS = readUrls(import.meta.env.VITE_NOSTR_RELAYS, [
  "wss://relay.primal.net",
  "wss://relay.nostr.net",
  "wss://nostr.data.haus",
  "wss://relay.angor.io",
  "wss://nostr.azzamo.net",
]);
const MQTT_BROKERS = readUrls(import.meta.env.VITE_MQTT_BROKERS, [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
]);

type Join = (config: JoinRoomConfig, code: string) => Room;

export function createLinks(code: string): Link[] {
  return [
    ...(NOSTR_RELAYS.length > 0
      ? [createLink(joinNostr, NOSTR_RELAYS, code)]
      : []),
    ...(MQTT_BROKERS.length > 0
      ? [createLink(joinMqtt, MQTT_BROKERS, code)]
      : []),
  ];
}

function createLink(join: Join, urls: string[], code: string): Link {
  let handlers: LinkHandlers;
  let room: Room | null = null;
  let messages: MessageAction<JsonValue> | null = null;
  let blobs: MessageAction<Blob> | null = null;
  let joinedAt = 0;
  let busy = false;
  let closed = false;

  const connect = async () => {
    const turnConfig = (await loadTurnServers()) as TurnServerConfig[];
    if (closed) return;
    room = join(
      {
        appId: APP_ID,
        identity: "none",
        maxReceiveBytes: MAX_RECEIVE_BYTES,
        relayConfig: { urls, warnOnRelayFailure: false },
        turnConfig,
      },
      code,
    );
    joinedAt = Date.now();
    messages = room.makeAction<JsonValue>("msg");
    blobs = room.makeAction<Blob>("blob");
    messages.onMessage((data, { peerId }) =>
      handlers.onMessage(peerId, data as unknown as Message),
    );
    blobs.onMessage((data, { peerId, metadata }) => {
      const { hash, type } = metadata as { hash: string; type: string };
      handlers.onBlob(peerId, hash, new Blob([data], { type }));
    });
    blobs.onReceiveProgress((_progress, { metadata }) => {
      if (metadata) handlers.onProgress((metadata as { hash: string }).hash);
    });
    room.onPeerJoin(({ peerId }) => handlers.onJoin(peerId));
    room.onPeerLeave(({ peerId }) => handlers.onLeave(peerId));
  };

  const rejoin = async () => {
    const previous = room;
    const peerIds = Object.keys(previous?.getPeers() ?? {});
    room = messages = blobs = null;
    await previous?.leave();
    peerIds.forEach((peerId) => handlers.onLeave(peerId));
    await connect();
  };

  const probe = async () => {
    if (busy || closed || !room) return;
    busy = true;
    try {
      const alive = await hasLivePeer(room);
      if (!alive && Date.now() - joinedAt > REJOIN_COOLDOWN_MS) await rejoin();
    } finally {
      busy = false;
    }
  };

  return {
    start: (next) => {
      handlers = next;
      void connect();
    },
    send: (message, peerId) => {
      messages
        ?.send(message as unknown as JsonValue, { target: peerId ?? null })
        .catch(() => undefined);
    },
    sendBlob: async (hash, blob, peerId) => {
      await blobs?.send(blob, {
        target: peerId,
        metadata: { hash, type: blob.type },
      });
    },
    probe: () => void probe(),
    close: () => {
      closed = true;
      void room?.leave();
    },
  };
}

async function hasLivePeer(room: Room): Promise<boolean> {
  const pings = Object.keys(room.getPeers()).map((peerId) =>
    Promise.race([room.ping(peerId), rejectAfter(PING_TIMEOUT_MS)]),
  );
  return Promise.any(pings).then(
    () => true,
    () => false,
  );
}

function rejectAfter(ms: number): Promise<never> {
  return new Promise((_resolve, reject) =>
    setTimeout(() => reject(new Error("timeout")), ms),
  );
}

function readUrls(value: string | undefined, fallback: string[]): string[] {
  if (value === undefined) return fallback;
  return value.split(",").filter(Boolean);
}
