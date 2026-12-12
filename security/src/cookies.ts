export type SameSite = "Strict" | "Lax" | "None";

export interface CookieOptions {
  name: string;
  value: string;
  // Omit for a browser-session cookie; 0 deletes the cookie.
  maxAgeSeconds?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: SameSite;
  path?: string;
  domain?: string;
}

// RFC 6265 token and cookie-octet sets. Anything else (";", ",", CR, LF,
// spaces, quotes) could end the attribute list or split the header.
const tokenPattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const valuePattern = /^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]*$/;
const pathPattern = /^\/[\x20-\x3a\x3c-\x7e]*$/;
const domainPattern = /^\.?[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

export class InsecureCookieError extends Error {
  override name = "InsecureCookieError";
}

// Returns every problem rather than the first, so a misconfigured deploy
// shows the whole fix at once. In production a session cookie must be
// HttpOnly (script cannot read it), Secure (never sent over http) and
// SameSite Lax or Strict (not sent on cross-site subrequests).
export function cookieProblems(options: CookieOptions, production: boolean): string[] {
  const problems: string[] = [];
  const { name, value, httpOnly = true, secure = true, sameSite = "Lax", path = "/", domain } = options;
  if (!tokenPattern.test(name)) problems.push("name has characters outside the RFC 6265 token set");
  if (!valuePattern.test(value)) problems.push("value has characters that need encoding (use base64url)");
  if (!pathPattern.test(path)) problems.push("path must start with / and contain no ; or control characters");
  if (domain !== undefined && !domainPattern.test(domain)) problems.push("domain is not a host name");
  if (options.maxAgeSeconds !== undefined && (!Number.isInteger(options.maxAgeSeconds) || options.maxAgeSeconds < 0)) {
    problems.push("maxAgeSeconds must be a non-negative integer");
  }
  // Browsers reject SameSite=None without Secure outright.
  if (sameSite === "None" && !secure) problems.push("SameSite=None requires Secure");
  if (name.startsWith("__Host-") && (!secure || path !== "/" || domain !== undefined)) {
    problems.push("__Host- cookies need Secure, Path=/ and no Domain");
  }
  if (name.startsWith("__Secure-") && !secure) problems.push("__Secure- cookies need Secure");
  if (production) {
    if (!httpOnly) problems.push("session cookies must be HttpOnly in production");
    if (!secure) problems.push("session cookies must be Secure in production");
    if (sameSite === "None") problems.push("session cookies must be SameSite=Lax or Strict in production");
  }
  return problems;
}

export function assertSecureCookie(options: CookieOptions, production: boolean): void {
  const problems = cookieProblems(options, production);
  if (problems.length) throw new InsecureCookieError(`Cookie ${JSON.stringify(options.name)}: ${problems.join("; ")}`);
}

export function serializeCookie(options: CookieOptions, production: boolean): string {
  assertSecureCookie(options, production);
  const { name, value, httpOnly = true, secure = true, sameSite = "Lax", path = "/", domain, maxAgeSeconds } = options;
  const parts = [`${name}=${value}`, `Path=${path}`];
  if (domain !== undefined) parts.push(`Domain=${domain}`);
  if (maxAgeSeconds !== undefined) parts.push(`Max-Age=${maxAgeSeconds}`);
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  parts.push(`SameSite=${sameSite}`);
  return parts.join("; ");
}

export interface SessionCookieOptions {
  // Without a prefix; "session" becomes "__Host-session" when secure.
  name: string;
  value: string;
  maxAgeSeconds?: number;
  sameSite?: "Strict" | "Lax";
  production: boolean;
}

// __Host- makes the browser refuse the cookie unless it is Secure, host-only
// and Path=/, so a sibling subdomain or plain-http page cannot plant or
// overwrite it. Local http development cannot set Secure, so it drops the prefix.
export function sessionCookie(options: SessionCookieOptions): string {
  const { production, sameSite = "Lax" } = options;
  // An empty base name would otherwise pass as the bare prefix "__Host-".
  if (!tokenPattern.test(options.name)) throw new InsecureCookieError("Cookie name must be a non-empty RFC 6265 token");
  return serializeCookie(
    {
      name: production ? `__Host-${options.name}` : options.name,
      value: options.value,
      ...(options.maxAgeSeconds === undefined ? {} : { maxAgeSeconds: options.maxAgeSeconds }),
      httpOnly: true,
      secure: production,
      sameSite,
      path: "/",
    },
    production,
  );
}

export function clearSessionCookie(name: string, production: boolean): string {
  return sessionCookie({ name, value: "", maxAgeSeconds: 0, production });
}
