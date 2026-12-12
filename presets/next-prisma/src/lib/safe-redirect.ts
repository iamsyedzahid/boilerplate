// Redirect targets come from the query string, so only same-origin relative
// paths are accepted; "//evil.example" and "/\evil.example" are protocol-relative
// in browsers and would leave the site.
const MAX_LENGTH = 512;
const probeOrigin = "http://same-origin.invalid";

export function safeRedirectPath(raw: unknown, fallback = "/account"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LENGTH) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  // Control characters (tab, newline) are stripped by URL parsers and can turn "/\t/x" into "//x".
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  try {
    const url = new URL(raw, probeOrigin);
    if (url.origin !== probeOrigin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
