import { useState } from "react";

import { cn } from "@repo/ui/lib/utils";

import type { Engine } from "../core/engine";
import { remoteUrl, screenUrl } from "../core/session";
import type { Status } from "../core/types";
import { QrCode } from "../lib/qr-code";
import { CodeForm } from "./code-form";
import type { Displays } from "./displays";
import { copyLink, SCREEN_COPIED } from "../shared/copy-link";
import { Sheet } from "../shared/sheet";

export function ConnectionButton({
  engine,
  display,
  devices,
}: {
  engine: Engine;
  display: Displays | undefined;
  devices: Status[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const remotes = devices.filter((device) => device.role === "remote").length;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        data-testid="connection"
        className="flex h-11 items-center gap-2 rounded-full bg-secondary px-4 text-[15px] font-medium"
      >
        <span
          className={cn(
            "size-2.5 rounded-full",
            display ? "bg-emerald-400" : "animate-pulse bg-amber-400",
          )}
        />
        {summarize(display)}
      </button>
      <Sheet
        open={isOpen}
        onOpenChange={setIsOpen}
        title={
          !display
            ? "Looking for the screen"
            : display.count > 1
              ? `${display.count} screens connected`
              : "Screen connected"
        }
        description={
          display
            ? `${display.have} of ${display.total} files are on ${display.count > 1 ? "every screen" : "the screen"}${remotes > 0 ? `, and ${remotes} more phone${remotes > 1 ? "s" : ""} joined` : ""}.`
            : "Keep the screen's page open and check that both devices are online. It reconnects by itself."
        }
      >
        <div className="flex items-center gap-4 rounded-2xl bg-secondary p-4">
          <QrCode
            value={remoteUrl(engine.code)}
            className="size-28 shrink-0 rounded-lg"
          />
          <div>
            <p className="font-mono text-2xl tracking-[0.15em]">
              {engine.code}
            </p>
            <p className="mt-1 text-sm leading-snug text-muted-foreground">
              Scan with another phone to share control.
            </p>
            <button
              type="button"
              onClick={() => void copyLink(remoteUrl(engine.code))}
              className="mt-2 h-11 rounded-full bg-accent px-4 text-[15px] font-medium"
            >
              Copy link
            </button>
          </div>
        </div>
        <div className="mt-6">
          <p className="font-medium">Move to another screen</p>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">
            Open {location.host}/screen/{engine.code} there. Once the files have
            arrived, the old screen can be closed.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void copyLink(screenUrl(engine.code), SCREEN_COPIED)
              }
              className="h-11 rounded-full bg-accent px-4 text-[15px] font-medium"
            >
              Copy screen link
            </button>
            <a
              href={screenUrl(engine.code)}
              className="flex h-11 items-center rounded-full bg-accent px-4 text-[15px] font-medium"
            >
              Use this device
            </a>
          </div>
        </div>
        <p className="mt-6 mb-2 font-medium">Control a different screen</p>
        <CodeForm />
      </Sheet>
    </>
  );
}

function summarize(display: Displays | undefined): string {
  if (!display) return "Connecting";
  if (display.have < display.total)
    return `Syncing ${display.have}/${display.total}`;
  return display.count > 1 ? `${display.count} screens` : "Connected";
}
