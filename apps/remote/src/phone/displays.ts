import type { Status } from "../core/types";

export type Displays = Status & { count: number };

export function combineDisplays(
  devices: Status[],
  live: string | null,
): Displays | undefined {
  const displays = devices.filter(({ role }) => role === "display");
  const slowest = [...displays].sort(
    (a, b) =>
      Number(a.showing === live) - Number(b.showing === live) ||
      b.total - b.have - (a.total - a.have),
  )[0];
  return (
    slowest && {
      ...slowest,
      count: displays.length,
      needsTap: displays.some(({ needsTap }) => needsTap),
      failed: displays.find(({ failed }) => failed)?.failed ?? null,
    }
  );
}
