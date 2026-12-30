import { useState } from "react";

export type SelectMode = "single" | "toggle" | "range";
export type Move = "left" | "right" | "up" | "down" | "start" | "end";

type Selection = {
  ids: string[];
  cursor: string | null;
  anchor: string | null;
};

const EMPTY: Selection = { ids: [], cursor: null, anchor: null };

export function useSelection(order: string[], live: string | null) {
  const [state, setState] = useState<Selection>(EMPTY);
  const ids = state.ids.filter((id) => order.includes(id));
  const cursor =
    state.cursor && order.includes(state.cursor) ? state.cursor : null;

  const select = (id: string, mode: SelectMode) => {
    if (mode === "range" && state.anchor && order.includes(state.anchor)) {
      setState({
        ids: between(order, state.anchor, id),
        cursor: id,
        anchor: state.anchor,
      });
    } else if (mode === "toggle") {
      const next = ids.includes(id)
        ? ids.filter((other) => other !== id)
        : [...ids, id];
      setState({ ids: next, cursor: id, anchor: id });
    } else {
      setState({ ids: [id], cursor: id, anchor: id });
    }
  };

  const move = (direction: Move, columns: number, isExtending: boolean) => {
    if (order.length === 0) return;
    const from = cursor ?? (live && order.includes(live) ? live : null);
    const index = from ? order.indexOf(from) : -1;
    const next = from ? target(index, direction, columns, order.length) : 0;
    select(order[next]!, isExtending ? "range" : "single");
  };

  const selectAll = () =>
    setState({
      ids: order,
      cursor: order.at(-1) ?? null,
      anchor: order[0] ?? null,
    });

  const clear = () => setState(EMPTY);

  return { ids, cursor, select, move, selectAll, clear };
}

export function neighbour(order: string[], removed: string[]): string | null {
  const gone = new Set(removed);
  const start = order.findIndex((id) => gone.has(id));
  return (
    order.slice(start).find((id) => !gone.has(id)) ??
    order.slice(0, Math.max(0, start)).at(-1) ??
    null
  );
}

function target(
  index: number,
  direction: Move,
  columns: number,
  count: number,
): number {
  const next = {
    left: index - 1,
    right: index + 1,
    up: index - columns,
    down: index + columns,
    start: 0,
    end: count - 1,
  }[direction];
  if (next >= 0 && next < count) return next;
  const isAboveLastRow =
    Math.floor(index / columns) < Math.floor((count - 1) / columns);
  return direction === "down" && isAboveLastRow ? count - 1 : index;
}

function between(order: string[], a: string, b: string): string[] {
  const [start, end] = [order.indexOf(a), order.indexOf(b)].sort(
    (left, right) => left - right,
  );
  return order.slice(start, end! + 1);
}
