import { useState } from "react";

import { cn } from "@repo/ui/lib/utils";

import type { Engine } from "../core/engine";
import { remoteUrl } from "../core/session";
import type { Status } from "../core/types";
import { QrCode } from "../lib/qr-code";
import { CodeForm } from "./code-form";
import { copyLink } from "../shared/copy-link";
import { Sheet } from "../shared/sheet";

export function ConnectionButton({
  engine,
  devices,
}: {
  engine: Engine;
  devices: Status[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const display = devices.find((device) => device.role === "display");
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
        title={display ? "Screen connected" : "Looking for the screen"}
        description={
          display
            ? `${display.have} of ${display.total} files are on the screen${remotes > 0 ? `, and ${remotes} more phone${remotes > 1 ? "s" : ""} joined` : ""}.`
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
        <p className="mt-6 mb-2 font-medium">Control a different screen</p>
        <CodeForm />
      </Sheet>
    </>
  );
}

function summarize(display: Status | undefined): string {
  if (!display) return "Connecting";
  if (display.have < display.total)
    return `Syncing ${display.have}/${display.total}`;
  return "Connected";
}
