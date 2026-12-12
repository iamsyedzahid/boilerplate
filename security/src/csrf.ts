// Matches the Fetch API Request, and anything with a headers.get method.
export interface RequestLike {
  method: string;
  headers: { get(name: string): string | null };
}

const safeMethods: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

// Origins are compared after URL parsing, so "https://App.example:443" and
// "https://app.example" match, while anything carrying a path, query or
// credentials is not an origin at all.
function normaliseOrigin(origin: string): string | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.origin === "null" || url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/") return null;
  return url.origin;
}

export function trustedOrigins(origins: readonly string[]): ReadonlySet<string> {
  return new Set(
    origins.map((origin) => {
      const normalised = normaliseOrigin(origin);
      if (normalised === null) throw new RangeError(`Not an origin: ${origin}`);
      return normalised;
    }),
  );
}

// Cookies are sent with cross-site form posts, so every unsafe method must
// prove it came from this site. Browsers send Origin on every cross-origin
// POST and on same-origin non-GET fetches; when it is missing (old browsers,
// some same-origin form posts), Sec-Fetch-Site: same-origin is accepted. A
// request with neither is refused, which also stops non-browser clients that
// carry a stolen cookie but forgot the header; give those token auth instead.
// Safe methods are not checked, so they must never change state.
export function isTrustedRequest(request: RequestLike, allowed: ReadonlySet<string>): boolean {
  if (safeMethods.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get("origin");
  if (origin !== null) {
    // Sandboxed frames, file: pages and some redirects send the literal "null".
    if (origin === "null") return false;
    const normalised = normaliseOrigin(origin);
    return normalised !== null && allowed.has(normalised);
  }
  return request.headers.get("sec-fetch-site") === "same-origin";
}
