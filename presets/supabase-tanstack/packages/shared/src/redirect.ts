const FALLBACK = "/account";
const BASE = "https://same-origin.invalid";

/**
 * A post-sign-in destination, kept only when it is a path on this site. Absolute URLs,
 * protocol-relative "//host", backslash tricks and control characters all fall back, so a crafted
 * link cannot send someone to another site after they sign in.
 */
export function safeRedirectPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) return FALLBACK;
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value))
    return FALLBACK;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return FALLBACK;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return FALLBACK;
  }
}
