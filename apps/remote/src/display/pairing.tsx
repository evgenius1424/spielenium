import { QrCode } from "../lib/qr-code";

export function Pairing({
  url,
  code,
  linked,
  count,
  onAdd,
  onEdit,
  onCopy,
  onOpenRoom,
}: {
  url: string;
  code: string;
  linked: boolean;
  count: number;
  onAdd: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onOpenRoom: () => void;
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
                ? `${count} ready. Pick one on your phone.`
                : "Add pictures, videos or words here or on your phone."
              : "Or open this address there."}
          </p>
          {!linked && (
            <p className="mt-[1vmin] text-[2.6vmin] font-medium whitespace-nowrap">
              {location.host}/{code}
            </p>
          )}
          <p
            className="mt-[4vmin] font-mono text-[7vmin] leading-none font-medium tracking-[0.18em]"
            data-testid="room-code"
          >
            {code}
          </p>
          <div
            className="mt-[4vmin] flex gap-[1.6vmin] portrait:justify-center"
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={onAdd}
              className="rounded-full bg-white px-[3.6vmin] py-[1.8vmin] text-[2.6vmin] leading-none font-semibold text-black transition-colors hover:bg-white/85"
            >
              {count > 0 ? "Add more" : "Add content"}
            </button>
            {count > 0 && (
              <button
                type="button"
                onClick={onEdit}
                className="rounded-full bg-white/12 px-[3.6vmin] py-[1.8vmin] text-[2.6vmin] leading-none font-semibold whitespace-nowrap transition-colors hover:bg-white/25"
              >
                Edit deck
              </button>
            )}
            <button
              type="button"
              onClick={onCopy}
              className="rounded-full bg-white/12 px-[3.6vmin] py-[1.8vmin] text-[2.6vmin] leading-none font-semibold transition-colors hover:bg-white/25"
            >
              Copy link
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenRoom}
            onDoubleClick={(event) => event.stopPropagation()}
            className="mt-[3vmin] text-[2.2vmin] text-white/60 underline underline-offset-4 transition-colors hover:text-white"
          >
            Continue a room from another device
          </button>
        </div>
      </div>
    </section>
  );
}
