import { useMemo } from "react";
import { encode } from "uqr";

const QUIET_ZONE = 2;

export function QrCode({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const { size, path } = useMemo(() => toPath(value), [value]);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={className}
      role="img"
      aria-label="Code to scan with your phone"
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#0a0a0c" />
    </svg>
  );
}

function toPath(value: string): { size: number; path: string } {
  const { data, size } = encode(value, { ecc: "M", border: QUIET_ZONE });
  const path = data
    .flatMap((row, y) =>
      row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");
  return { size, path };
}
