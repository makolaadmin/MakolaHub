import { encode } from "uqr";

/** A QR code's modules as one SVG path, and its size in modules. */
export function qrPath(value: string): { size: number; d: string } {
  const { size, data } = encode(value, { ecc: "M", border: 0 });
  let d = "";
  data.forEach((row, y) => {
    row.forEach((on, x) => {
      if (on) d += `M${x} ${y}h1v1h-1z`;
    });
  });
  return { size, d };
}

/**
 * A QR code as one SVG path (ADR-128): crisp at any print size, no image request. Error
 * correction M, so a scuffed corner still reads; the quiet zone is left to the label's margin.
 */
export function QrCode({
  value,
  path,
  className,
}: {
  value?: string;
  /** Made once with `qrPath` when many labels show the same code. */
  path?: { size: number; d: string };
  className?: string;
}) {
  const { size, d } = path ?? qrPath(value ?? "");
  return (
    <svg className={className} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
}
