import { useEffect, useState } from "react";

import type { Engine } from "../core/engine";

export function useBlobUrl(engine: Engine, hash?: string): string | null {
  const [entry, setEntry] = useState<{ hash: string; url: string } | null>(
    null,
  );

  useEffect(() => {
    if (!hash) return;
    let url: string | null = null;
    let cancelled = false;
    const load = async () => {
      const blob = await engine.getBlob(hash);
      if (!blob || cancelled || url) return;
      url = URL.createObjectURL(blob);
      setEntry({ hash, url });
    };
    const unsubscribe = engine.onBlob(hash, () => void load());
    void load();
    return () => {
      cancelled = true;
      unsubscribe();
      if (url) URL.revokeObjectURL(url);
    };
  }, [engine, hash]);

  return entry && entry.hash === hash ? entry.url : null;
}
