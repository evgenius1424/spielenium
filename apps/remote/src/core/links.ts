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

const APP_ID = "evgenius1424/spielenium-remote-v2";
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

export function createLink(join: Join, urls: string[], code: string): Link {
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
        ...(import.meta.env.VITE_TEST_STUN
          ? {
              rtcConfig: {
                iceServers: [{ urls: import.meta.env.VITE_TEST_STUN }],
              },
            }
          : {}),
        identity: "none",
        maxReceiveBytes: MAX_RECEIVE_BYTES,
        relayConfig: { urls, warnOnRelayFailure: false },
        turnConfig,
      },
      code,
    );
    joinedAt = Date.now();
    const active = room;
    messages = room.makeAction<JsonValue>("msg");
    blobs = room.makeAction<Blob>("blob");
    messages.onMessage(
      (data, { peerId }) =>
        !closed &&
        active === room &&
        handlers.onMessage(peerId, data as unknown as Message),
    );
    blobs.onMessage((data, { peerId, metadata }) => {
      if (closed || active !== room || !metadata) return;
      const { hash, type } = metadata as { hash: string; type: string };
      if (
        typeof hash === "string" &&
        typeof type === "string" &&
        type.length < 256
      )
        handlers.onBlob(peerId, hash, new Blob([data], { type }));
    });
    blobs.onReceiveProgress((_progress, { metadata, peerId }) => {
      if (!closed && active === room && metadata)
        handlers.onProgress((metadata as { hash: string }).hash, peerId);
    });
    room.onPeerJoin(
      ({ peerId }) => !closed && active === room && handlers.onJoin(peerId),
    );
    room.onPeerLeave(
      ({ peerId }) => !closed && active === room && handlers.onLeave(peerId),
    );
  };

  const rejoin = async () => {
    const previous = room;
    const peerIds = Object.keys(previous?.getPeers() ?? {});
    room = messages = blobs = null;
    await previous?.leave().catch(() => undefined);
    if (closed) return;
    peerIds.forEach((peerId) => handlers.onLeave(peerId));
    await connect();
  };

  const probe = async () => {
    if (busy || closed) return;
    busy = true;
    try {
      if (!room) return await connect();
      const alive = await hasLivePeer(room);
      if (!closed && !alive && Date.now() - joinedAt > REJOIN_COOLDOWN_MS)
        await rejoin();
    } catch {
      room = messages = blobs = null;
    } finally {
      busy = false;
    }
  };

  return {
    start: (next) => {
      handlers = next;
      void probe();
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
      void room?.leave().catch(() => undefined);
      room = messages = blobs = null;
    },
  };
}

async function hasLivePeer(room: Room): Promise<boolean> {
  const pings = Object.keys(room.getPeers()).map((peerId) =>
    Promise.race([room.ping(peerId), rejectAfter(PING_TIMEOUT_MS)]),
  );
  return (
    pings.length > 0 &&
    Promise.all(pings).then(
      () => true,
      () => false,
    )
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
