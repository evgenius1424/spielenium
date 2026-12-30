import { QrCode } from "../lib/qr-code";

export function Pairing({
  url,
  code,
  linked,
  count,
}: {
  url: string;
  code: string;
  linked: boolean;
  count: number;
}) {
  return (
    <section className="absolute inset-0 grid animate-in place-items-center duration-500 fade-in">
      <div className="flex items-center gap-[6vmin] portrait:flex-col">
        <QrCode value={url} className="size-[44vmin] rounded-[3vmin]" />
        <div className="max-w-[60vmin] portrait:text-center">
          <h1 className="text-[6vmin] leading-[1.05] font-semibold tracking-tight">
            {linked ? "Phone connected" : "Scan with your phone"}
          </h1>
          <p className="mt-[2vmin] text-[2.6vmin] leading-snug text-balance text-white/60">
            {linked
              ? count > 0
                ? "Pick something to show it here."
                : "Add pictures, videos or words on your phone."
              : `Or open ${location.host}/remote and enter this code.`}
          </p>
          <p
            className="mt-[4vmin] font-mono text-[7vmin] leading-none font-medium tracking-[0.18em]"
            data-testid="room-code"
          >
            {code}
          </p>
        </div>
      </div>
    </section>
  );
}
