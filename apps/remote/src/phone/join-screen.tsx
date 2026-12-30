import { ScreenShare } from "lucide-react";

import { CodeForm } from "./code-form";

export function JoinScreen() {
  return (
    <main className="flex h-dvh flex-col justify-between px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div>
        <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance">
          Turn this phone into the remote
        </h1>
        <p className="mt-4 text-lg leading-snug text-muted-foreground">
          Open {location.host} on the big screen, then scan the code it shows
          with your camera. Or type it here.
        </p>
        <div className="mt-8">
          <CodeForm />
        </div>
      </div>
      <a
        href="/screen"
        className="flex items-center justify-center gap-2 py-3 text-muted-foreground"
      >
        <ScreenShare className="size-5" />
        Use this device as the screen
      </a>
    </main>
  );
}
