import { useRef, useState } from "react";

export function LetterRail({
  letters,
  onPick,
}: {
  letters: string[];
  onPick: (letter: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);

  const scrub = (event: React.PointerEvent) => {
    const bounds = ref.current?.getBoundingClientRect();
    if (!bounds) return;
    const ratio = (event.clientY - bounds.top) / bounds.height;
    const index = Math.min(
      letters.length - 1,
      Math.max(0, Math.floor(ratio * letters.length)),
    );
    const letter = letters[index];
    if (!letter || letter === active) return;
    setActive(letter);
    navigator.vibrate?.(5);
    onPick(letter);
  };

  return (
    <>
      <div
        ref={ref}
        aria-hidden
        data-testid="letter-rail"
        className="absolute inset-y-1 right-0 flex w-8 touch-none flex-col justify-around text-center text-xs leading-none font-semibold text-muted-foreground"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          scrub(event);
        }}
        onPointerMove={(event) => event.buttons > 0 && scrub(event)}
        onPointerUp={() => setActive(null)}
        onPointerCancel={() => setActive(null)}
      >
        {letters.map((letter) => (
          <span
            key={letter}
            className={letter === active ? "text-foreground" : undefined}
          >
            {letter}
          </span>
        ))}
      </div>
      {active && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 grid size-24 -translate-1/2 place-items-center rounded-3xl bg-black/80 text-5xl font-semibold backdrop-blur-xl">
          {active}
        </div>
      )}
    </>
  );
}
