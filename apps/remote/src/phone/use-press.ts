import { useRef } from "react";

const HOLD_MS = 420;
const MOVE_TOLERANCE_PX = 10;

export function usePress(onTap: () => void, onHold: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const origin = useRef({ x: 0, y: 0 });
  const wasHeld = useRef(false);

  const cancel = () => clearTimeout(timer.current);
  const hold = () => {
    cancel();
    if (wasHeld.current) return;
    wasHeld.current = true;
    navigator.vibrate?.(20);
    onHold();
  };

  return {
    onPointerDown: (event: React.PointerEvent) => {
      wasHeld.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      cancel();
      timer.current = setTimeout(hold, HOLD_MS);
    },
    onPointerMove: (event: React.PointerEvent) => {
      const distance = Math.hypot(
        event.clientX - origin.current.x,
        event.clientY - origin.current.y,
      );
      if (distance > MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      hold();
    },
    onClick: () => {
      if (!wasHeld.current) onTap();
      wasHeld.current = false;
    },
  };
}
