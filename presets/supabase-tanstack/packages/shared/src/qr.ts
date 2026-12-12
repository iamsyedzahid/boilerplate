/** Longest QR data URI accepted; Auth draws each module as its own rect, about 320 KB of SVG. */
const MAX_QR_LENGTH = 1_000_000;

/**
 * True only for an SVG data URI, which screens render through an image element (web <img>,
 * mobile expo-image). Image elements never run scripts inside SVG, so the markup is never injected
 * into the page; anything else (http URLs, javascript:, other data types) is refused.
 */
export function isSvgDataUri(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_QR_LENGTH &&
    /^data:image\/svg\+xml(;[a-z0-9=._-]+)*,/i.test(value)
  );
}

/**
 * Wraps the raw SVG markup Auth returns as a base64 data URI. Base64 keeps characters such as `#`
 * from ending the URI early, and the result is only ever an image source.
 */
export function svgDataUri(markup: string) {
  return `data:image/svg+xml;base64,${btoa(markup)}`;
}

/** supabase-js prefixes the raw markup with `data:image/svg+xml;utf-8,`; this undoes that. */
export function svgMarkupFromClient(qrCode: string) {
  return qrCode.slice(qrCode.indexOf(",") + 1);
}
