import type { Clock } from "./types";

export function isNewer(a: Clock, b: Clock): boolean {
  return a.n > b.n || (a.n === b.n && a.by > b.by);
}
