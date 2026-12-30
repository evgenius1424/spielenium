import { useEffect } from "react";

export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || disposed) return;
      if (lock && !lock.released) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (disposed) void lock.release();
      } catch {
        lock = null;
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    document.addEventListener("pointerdown", acquire);
    return () => {
      disposed = true;
      void lock?.release();
      document.removeEventListener("visibilitychange", acquire);
      document.removeEventListener("pointerdown", acquire);
    };
  }, []);
}
