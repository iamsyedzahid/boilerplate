const htmlEscapes: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  // Backtick delimits attributes in old IE and some email clients.
  "`": "&#96;",
};

// Safe for element text and for quoted attribute values. Unquoted attributes,
// <script>, <style> and event-handler attributes need different encoding and
// must never receive untrusted values.
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"'`]/g, (char) => htmlEscapes[char] ?? char);
}

const allowedProtocols: ReadonlySet<string> = new Set(["http:", "https:", "mailto:"]);

// Parsed with the WHATWG URL parser, as browsers do, so "java\tscript:" and
// " javascript:" are seen as javascript: rather than slipping past a prefix check.
// Only absolute URLs are accepted: emails and feeds have no base to resolve against.
export function safeUrl(value: string): string | null {
  if (value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!allowedProtocols.has(url.protocol)) return null;
  // Credentials in a link ("https://bank.example@evil.example") exist to deceive.
  if (url.username !== "" || url.password !== "") return null;
  return url.href;
}

const safeHtmlBrand: unique symbol = Symbol("SafeHtml");

// A value that is already escaped markup. Only the html tag and attrUrl make
// one, so a plain string can never be passed off as trusted HTML.
export interface SafeHtml {
  readonly [safeHtmlBrand]: true;
  readonly value: string;
  toString(): string;
}

function trusted(value: string): SafeHtml {
  return {
    [safeHtmlBrand]: true,
    value,
    toString: () => value,
  };
}

export function isSafeHtml(value: unknown): value is SafeHtml {
  return typeof value === "object" && value !== null && (value as Partial<SafeHtml>)[safeHtmlBrand] === true;
}

export type HtmlValue = string | number | boolean | null | undefined | SafeHtml | readonly HtmlValue[];

function render(value: HtmlValue): string {
  if (value === null || value === undefined || value === false || value === true) return "";
  if (isSafeHtml(value)) return value.value;
  if (Array.isArray(value)) return value.map(render).join("");
  return escapeHtml(String(value));
}

// Every interpolated value is escaped unless it is itself SafeHtml, so nested
// templates compose while user data never becomes markup.
export function html(strings: TemplateStringsArray, ...values: readonly HtmlValue[]): SafeHtml {
  let out = strings[0] ?? "";
  values.forEach((value, index) => {
    out += render(value) + (strings[index + 1] ?? "");
  });
  return trusted(out);
}

// For href/src: escaping alone cannot stop javascript: URLs, so the protocol
// is checked first and an unsafe link fails loudly instead of rendering.
export function attrUrl(value: string): SafeHtml {
  const url = safeUrl(value);
  if (url === null) throw new RangeError("Refusing a URL that is not absolute http, https or mailto");
  return trusted(escapeHtml(url));
}
