import type { Message, Clock, Deck, RoomState, Status, BlobRef } from "./types";
export function valid(m: Message) {
  try {
    switch (m.t) {
      case "digest":
        return (
          hash(m.room) && (m.deck === null || hash(m.deck)) && status(m.status)
        );
      case "pull":
        return typeof m.room === "boolean" && typeof m.deck === "boolean";
      case "sync":
        return room(m.state) && (!m.deck || deck(m.deck)) && status(m.status);
      case "deck":
        return deck(m.deck);
      case "state":
        return room(m.state);
      case "status":
        return status(m.status);
      case "want":
      case "lack":
        return hash(m.hash);
      default:
        return false;
    }
  } catch {
    return false;
  }
}
function id(v: unknown) {
  return typeof v === "string" && v.length > 0 && v.length <= 256;
}
function nullable(v: unknown) {
  return v === null || id(v);
}
function hash(v: string) {
  return typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
}
function number(v: number) {
  return Number.isSafeInteger(v) && v >= 0 && v <= 1e12;
}
function clock(c: Clock) {
  return number(c.n) && (id(c.by) || (c.n === 0 && c.by === ""));
}
function ref(b: BlobRef) {
  return hash(b.hash) && number(b.size) && typeof b.type === "string";
}
function room(r: RoomState) {
  return (
    clock(r.clock) &&
    (r.presented === undefined ||
      (clock(r.presented) && r.presented.n <= r.clock.n)) &&
    nullable(r.deckId) &&
    nullable(r.live) &&
    typeof r.blank === "boolean" &&
    typeof r.paused === "boolean" &&
    Array.isArray(r.played) &&
    r.played.every(id) &&
    (r.marks === undefined ||
      (Array.isArray(r.marks) &&
        r.marks.every(
          (m) =>
            id(m.id) &&
            typeof m.value === "boolean" &&
            clock(m.clock) &&
            m.clock.n <= r.clock.n,
        )))
  );
}
function deck(d: Deck) {
  return (
    id(d.id) &&
    clock(d.clock) &&
    typeof d.name === "string" &&
    (d.owner === undefined || id(d.owner)) &&
    (!d.named || (clock(d.named) && d.named.n <= d.clock.n)) &&
    (d.removed === undefined ||
      (Array.isArray(d.removed) && d.removed.every(id))) &&
    Array.isArray(d.items) &&
    d.items.every(
      (i) =>
        id(i.id) &&
        typeof i.label === "string" &&
        ["image", "video", "text"].includes(i.kind) &&
        (i.group === undefined || typeof i.group === "string") &&
        (i.position === undefined || number(i.position)) &&
        (!i.edited || (clock(i.edited) && i.edited.n <= d.clock.n)) &&
        (!i.media || ref(i.media)) &&
        (!i.thumb || ref(i.thumb)) &&
        (i.url === undefined ||
          (typeof i.url === "string" && /^https?:\/\//i.test(i.url))),
    )
  );
}
function status(s: Status) {
  return (
    id(s.deviceId) &&
    (s.acknowledged === undefined || clock(s.acknowledged)) &&
    (s.sequence === undefined || number(s.sequence)) &&
    ["display", "remote"].includes(s.role) &&
    nullable(s.showing) &&
    nullable(s.failed) &&
    number(s.have) &&
    number(s.total) &&
    typeof s.needsTap === "boolean"
  );
}
