import { Engine } from "./engine";
import { createCode, createId, isCode } from "./ids";
import { createLinks } from "./links";
import { createBrowserStore } from "./store";
import type { Role } from "./types";

const DEVICE_KEY = "spielenium:device";
const DISPLAY_ROOM_KEY = "spielenium:display-room";
const REMOTE_ROOM_KEY = "spielenium:remote-room";

export function openSession(role: Role, code: string): Engine {
  if (role === "remote") write(REMOTE_ROOM_KEY, code);
  const engine = new Engine({
    code,
    role,
    deviceId: `${readOrCreate(DEVICE_KEY, createId)}:${role}`,
    store: createBrowserStore(),
    links: createLinks(code),
  });
  void engine.start();
  const probe = () => {
    if (document.visibilityState === "visible") engine.probe();
  };
  document.addEventListener("visibilitychange", probe);
  window.addEventListener("pageshow", (event) => event.persisted && probe());
  window.addEventListener("online", probe);
  return engine;
}

export function displayRoom(): string {
  const saved = read(DISPLAY_ROOM_KEY);
  return saved && isCode(saved) ? saved : resetDisplayRoom();
}

export function resetDisplayRoom(): string {
  const code = createCode();
  write(DISPLAY_ROOM_KEY, code);
  return code;
}

export function claimDisplayRoom(code: string): void {
  write(DISPLAY_ROOM_KEY, code);
}

export function lastRemoteRoom(): string | null {
  return read(REMOTE_ROOM_KEY);
}

export function remoteUrl(code: string): string {
  return `${location.origin}/r/${code}`;
}

export function screenUrl(code: string): string {
  return `${location.origin}/screen/${code}`;
}

function readOrCreate(key: string, create: () => string): string {
  const existing = read(key);
  if (existing) return existing;
  const value = create();
  write(key, value);
  return value;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}
