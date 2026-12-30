const CACHE_KEY = "spielenium:ice";
const CACHE_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 2_500;

export async function loadTurnServers(): Promise<RTCIceServer[]> {
  const cached = readCache();
  if (cached) return cached;
  try {
    const response = await fetch("/api/ice", {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { iceServers } = (await response.json()) as {
      iceServers: RTCIceServer[];
    };
    if (iceServers.length > 0) {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ iceServers, at: Date.now() }),
      );
    }
    return iceServers;
  } catch {
    return [];
  }
}

function readCache(): RTCIceServer[] | null {
  try {
    const { iceServers, at } = JSON.parse(
      localStorage.getItem(CACHE_KEY) ?? "",
    );
    return Date.now() - at < CACHE_MS ? iceServers : null;
  } catch {
    return null;
  }
}
