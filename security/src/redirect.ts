// Redirect targets come from the query string, so only same-origin relative
// paths are accepted. "//host" and "/\host" are protocol-relative in browsers,
// and servers or proxies that decode before redirecting turn "/%2F%2Fhost" into
// "//host", so decoded forms are checked as well.
export const MAX_REDIRECT_LENGTH = 2048;
const probeOrigin = "http://same-origin.invalid";

// Controls, format characters (bidi, zero-width), line/paragraph separators,
// and look-alike slashes some parsers or users' eyes treat as "/" or "\".
const forbidden = /[\p{C}\u2028\u2029\uff0f\uff3c\u2044\u2215\u29f8\u29f9\ufe68]/u;

function unsafeShape(path: string): boolean {
  return !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || forbidden.test(path);
}

// Decodes repeatedly so double or triple encoding cannot hide "//" or "\".
function decodedForms(raw: string): string[] | null {
  const forms = [raw];
  let current = raw;
  for (let round = 0; round < 3; round += 1) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return null;
    }
    if (next === current) return forms;
    forms.push(next);
    current = next;
  }
  // Still changing after three rounds: nobody legitimately encodes that deep.
  return null;
}

export function safeRedirectPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_REDIRECT_LENGTH) return fallback;
  const forms = decodedForms(raw);
  if (!forms || forms.some(unsafeShape)) return fallback;
  try {
    const url = new URL(raw, probeOrigin);
    if (url.origin !== probeOrigin) return fallback;
    const normalised = `${url.pathname}${url.search}${url.hash}`;
    // Dot segments ("/a/..//host") can collapse into a protocol-relative path.
    return unsafeShape(normalised) ? fallback : normalised;
  } catch {
    return fallback;
  }
}
