import { qrPath } from "@/lib/qr";

// Drawn as SVG elements by React, so no markup string is injected and the
// strict CSP (img-src 'self', no data: URLs) needs no exception.
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = qrPath(value);
  const quiet = 4;
  const box = size + quiet * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-quiet} ${-quiet} ${box} ${box}`}
      width={200}
      height={200}
      shapeRendering="crispEdges"
      className="qr"
    >
      <rect x={-quiet} y={-quiet} width={box} height={box} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
