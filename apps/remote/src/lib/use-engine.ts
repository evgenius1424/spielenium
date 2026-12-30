import { useSyncExternalStore } from "react";

import type { Engine, Snapshot } from "../core/engine";

export function useSnapshot(engine: Engine): Snapshot {
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot);
}
