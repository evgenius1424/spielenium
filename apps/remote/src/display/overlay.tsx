import { QrCode } from "../lib/qr-code";

export function Overlay({
  url,
  code,
  linked,
}: {
  url: string;
  code: string;
  linked: boolean;
}) {
  return (
    <aside className="absolute bottom-6 left-6 flex animate-in items-center gap-4 rounded-2xl bg-black/70 p-3 pr-6 backdrop-blur-xl duration-200 fade-in">
      <QrCode value={url} className="size-24 rounded-lg" />
      <div>
        <p className="font-mono text-2xl tracking-[0.15em]">{code}</p>
        <p className="mt-1 text-sm text-white/60">
          {linked ? "Phone connected" : "Waiting for a phone"}
        </p>
      </div>
    </aside>
  );
}
