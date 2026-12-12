// Builds response security headers as a plain record so any framework can
// apply it; see README for adapters. Kept free of Node APIs so it runs at the edge.

export type HeaderRecord = Record<string, string>;

// 16 random bytes is the CSP spec's recommended minimum for a nonce.
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

// A source with ";" or "," would start a new directive or policy, and CR/LF
// would split the header itself, so extra sources are checked, not trusted.
const sourcePattern = /^(?:'(?:self|none|unsafe-inline|unsafe-eval|strict-dynamic|wasm-unsafe-eval|report-sample|sha(?:256|384|512)-[A-Za-z0-9+/=]+)'|[a-z][a-z0-9+.-]*:|(?:[a-z][a-z0-9+.-]*:\/\/)?(?:\*\.)?[A-Za-z0-9.-]+(?::\d{1,5}|:\*)?(?:\/[A-Za-z0-9._~%!$&()*+=:@/-]*)?)$/;

function checkSource(source: string): string {
  if (!sourcePattern.test(source)) throw new RangeError(`Invalid CSP source: ${JSON.stringify(source)}`);
  return source;
}

const noncePattern = /^[A-Za-z0-9+/_-]{16,}={0,2}$/;

export type CspDirective =
  | "default-src"
  | "script-src"
  | "style-src"
  | "img-src"
  | "font-src"
  | "connect-src"
  | "media-src"
  | "worker-src"
  | "frame-src"
  | "manifest-src"
  | "form-action";

export interface CspOptions {
  nonce: string;
  dev?: boolean;
  // Extra sources appended to a directive, e.g. { "img-src": ["https://images.example"] }.
  extraSources?: Partial<Record<CspDirective, readonly string[]>>;
  // Origins allowed to frame this page; empty means nobody.
  frameAncestors?: readonly string[];
  // Off on plain-http origins, where upgrading would point assets at https and break them.
  upgradeInsecureRequests?: boolean;
  reportTo?: string;
}

export function contentSecurityPolicy(options: CspOptions): string {
  const { nonce, dev = false, extraSources = {}, frameAncestors = [], upgradeInsecureRequests = true } = options;
  if (!noncePattern.test(nonce)) throw new RangeError("Nonce must be at least 16 base64 characters");
  const base: Record<CspDirective, string[]> = {
    "default-src": ["'self'"],
    // strict-dynamic lets nonced scripts load their own chunks; 'self' is the
    // fallback for browsers without it. Dev servers need eval for hot reload.
    "script-src": [`'nonce-${nonce}'`, "'strict-dynamic'", "'self'", ...(dev ? ["'unsafe-eval'"] : [])],
    // Dev overlays inject inline styles; production styles are files or nonced.
    "style-src": ["'self'", dev ? "'unsafe-inline'" : `'nonce-${nonce}'`],
    "img-src": ["'self'", "data:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...(dev ? ["ws:"] : [])],
    "media-src": ["'self'"],
    "worker-src": ["'self'"],
    "frame-src": ["'none'"],
    "manifest-src": ["'self'"],
    "form-action": ["'self'"],
  };
  for (const [directive, sources] of Object.entries(extraSources) as [CspDirective, readonly string[]][]) {
    const list = base[directive].filter((source) => source !== "'none'");
    list.push(...sources.map(checkSource));
    base[directive] = list;
  }
  const directives = Object.entries(base).map(([name, sources]) => `${name} ${sources.join(" ")}`);
  directives.push(
    "object-src 'none'",
    "base-uri 'none'",
    `frame-ancestors ${frameAncestors.length ? frameAncestors.map(checkSource).join(" ") : "'none'"}`,
  );
  if (upgradeInsecureRequests) directives.push("upgrade-insecure-requests");
  if (options.reportTo !== undefined) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(options.reportTo)) throw new RangeError("reportTo must be a report group name");
    directives.push(`report-to ${options.reportTo}`);
  }
  return directives.join("; ");
}

// Features the page never uses are switched off so injected script or a
// framed page cannot prompt for them. Add a feature with an allowlist, e.g.
// { camera: "self" }, only where the product needs it.
const defaultPermissions: Readonly<Record<string, string>> = {
  accelerometer: "",
  autoplay: "",
  camera: "",
  "display-capture": "",
  geolocation: "",
  gyroscope: "",
  magnetometer: "",
  microphone: "",
  midi: "",
  payment: "",
  usb: "",
  "browsing-topics": "",
};

export function permissionsPolicy(overrides: Readonly<Record<string, "self" | "" | `"${string}"`>> = {}): string {
  return Object.entries({ ...defaultPermissions, ...overrides })
    .map(([feature, allow]) => {
      if (!/^[a-z-]+$/.test(feature)) throw new RangeError(`Invalid permission feature: ${feature}`);
      if (/[\r\n;,]/.test(allow)) throw new RangeError(`Invalid allowlist for ${feature}`);
      return `${feature}=(${allow})`;
    })
    .join(", ");
}

export interface SecurityHeaderOptions extends CspOptions {
  // HSTS is ignored by browsers over http, but leave it off on hosts that may
  // still need plain http, since it is cached for max-age.
  hsts?: { maxAgeSeconds: number; includeSubDomains: boolean; preload: boolean } | false;
  permissions?: Parameters<typeof permissionsPolicy>[0];
  // "same-site" when a sibling subdomain must embed this origin's resources.
  crossOriginResourcePolicy?: "same-origin" | "same-site" | "cross-origin";
}

export function securityHeaders(options: SecurityHeaderOptions): HeaderRecord {
  const { hsts = { maxAgeSeconds: 63_072_000, includeSubDomains: true, preload: false } } = options;
  const headers: HeaderRecord = {
    "Content-Security-Policy": contentSecurityPolicy(options),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    // Older browsers that ignore CSP frame-ancestors still honour this.
    "X-Frame-Options": options.frameAncestors?.length ? "SAMEORIGIN" : "DENY",
    "Permissions-Policy": permissionsPolicy(options.permissions),
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": options.crossOriginResourcePolicy ?? "same-origin",
    // Stops Flash/Acrobat-era cross-domain policy files from granting access.
    "X-Permitted-Cross-Domain-Policies": "none",
  };
  if (hsts) {
    if (!Number.isInteger(hsts.maxAgeSeconds) || hsts.maxAgeSeconds < 0) throw new RangeError("HSTS max-age must be a non-negative integer");
    headers["Strict-Transport-Security"] = [
      `max-age=${hsts.maxAgeSeconds}`,
      ...(hsts.includeSubDomains ? ["includeSubDomains"] : []),
      ...(hsts.preload ? ["preload"] : []),
    ].join("; ");
  }
  return headers;
}
