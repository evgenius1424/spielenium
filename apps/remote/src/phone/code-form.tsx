import { useState } from "react";

import { CODE_LENGTH, isCode, normalizeCode } from "../core/ids";
import { remoteUrl } from "../core/session";

export function CodeForm({
  toUrl = remoteUrl,
}: {
  toUrl?: (code: string) => string;
}) {
  const [code, setCode] = useState("");

  const change = (value: string) => {
    const next = normalizeCode(value.split("/").pop() ?? "");
    setCode(next);
    if (isCode(next)) location.assign(toUrl(next));
  };

  return (
    <label className="block">
      <span className="sr-only">Screen code</span>
      <input
        value={code}
        onChange={(event) => change(event.target.value)}
        placeholder={"•".repeat(CODE_LENGTH)}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        className="h-20 w-full rounded-2xl border bg-card text-center font-mono text-4xl tracking-[0.25em] outline-none placeholder:text-white/20 focus:border-white/40"
      />
    </label>
  );
}
