// Upload checks that run on raw bytes, with no Node APIs, so the same code
// works in a Node route, an edge function or Bun. Re-encoding (which strips
// anything this scan cannot see) lives in uploads-sharp.ts.

export type FileType = "png" | "jpeg" | "webp" | "gif" | "pdf";

export const mimeTypes: Readonly<Record<FileType, string>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
};

const extensions: Readonly<Record<FileType, readonly string[]>> = {
  png: ["png"],
  jpeg: ["jpg", "jpeg"],
  webp: ["webp"],
  gif: ["gif"],
  pdf: ["pdf"],
};

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

// The type comes from the file's leading bytes only. The extension and the
// browser's MIME type are attacker-controlled and are never trusted.
export function sniffType(bytes: Uint8Array): FileType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "webp";
  if (startsWith(bytes, ascii("GIF87a")) || startsWith(bytes, ascii("GIF89a"))) return "gif";
  // PDF readers accept the header anywhere in the first 1 KiB; requiring it at
  // offset 0 refuses files that are something else first and a PDF second.
  if (startsWith(bytes, ascii("%PDF-"))) return "pdf";
  return null;
}

// Lower-cases ASCII only and maps every byte to one char, so offsets and
// multi-byte sequences cannot hide a marker the way a UTF-8 decode might.
function latin1Lower(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const size = 0x8000;
  for (let start = 0; start < bytes.length; start += size) {
    const slice = bytes.subarray(start, start + size);
    const lowered = new Uint8Array(slice.length);
    for (let index = 0; index < slice.length; index += 1) {
      const byte = slice[index] ?? 0;
      lowered[index] = byte >= 0x41 && byte <= 0x5a ? byte + 0x20 : byte;
    }
    chunks.push(String.fromCharCode(...lowered));
  }
  return chunks.join("");
}

// Markup or script inside an image or PDF is a polyglot: harmless as that
// type, but dangerous if any server, CDN or browser ever treats it as HTML,
// SVG or PHP.
// eslint-disable-next-line no-script-url -- searched for as a marker, never navigated to
const markupMarkers = ["<?php", "<script", "<html", "<svg", "<!doctype", "<iframe", "<body", "<object", "<embed", "javascript:"];

// PDF actions that run code or open other files when the document is viewed.
// Names may hex-escape letters ("/J#61vaScript"), so those are decoded first.
// Stream bodies are skipped: compressed bytes match short names by chance.
// Actions hidden inside compressed object streams are not seen, which is why
// downloadHeaders never serves a PDF inline.
const pdfActiveNames = ["/javascript", "/js", "/launch", "/embeddedfile", "/richmedia", "/xfa", "/openaction", "/aa"];

function hasPdfActiveContent(text: string): boolean {
  const decoded = text.replace(/stream\r?\n[\s\S]*?endstream/g, "stream endstream").replace(/#([0-9a-f]{2})/g, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)).toLowerCase());
  // A name ends at whitespace or a delimiter; "/jsx" or "/aardvark" are other names.
  return pdfActiveNames.some((name) => new RegExp(`${name.replace("/", "\\/")}(?=[\\s/<>\\[\\]()%{}]|$)`).test(decoded));
}

export type FileNameProblem = "bad_name";

const windowsReserved = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])$/i;

// One base name and one extension, nothing that could be read as a path or
// hide the real extension. "photo.png.exe", "photo.php.png", "..png",
// "a/b.png", "photo\u202egnp.exe" and "CON.png" are all refused.
export function fileExtension(name: string): string | null {
  if (name.length === 0 || name.length > 255) return null;
  if (name !== name.normalize("NFC")) return null;
  if (/[\p{C}\u2028\u2029/\\:*?"<>|]/u.test(name)) return null;
  const parts = name.split(".");
  if (parts.length !== 2) return null;
  const [base, extension] = parts as [string, string];
  if (!base || !extension || base.trim() !== base || extension.trim() !== extension) return null;
  if (windowsReserved.test(base)) return null;
  return /^[A-Za-z0-9]{1,8}$/.test(extension) ? extension.toLowerCase() : null;
}

export type UploadProblem = "empty" | "too_large" | "bad_name" | "unsupported_type" | "extension_mismatch" | "embedded_markup" | "active_content";

export type UploadCheck = { ok: true; type: FileType; mimeType: string } | { ok: false; reason: UploadProblem };

export interface UploadPolicy {
  maxBytes: number;
  allowed: readonly FileType[];
}

export function inspectUpload(file: { name: string; bytes: Uint8Array }, policy: UploadPolicy): UploadCheck {
  if (!Number.isInteger(policy.maxBytes) || policy.maxBytes < 1) throw new RangeError("maxBytes must be a positive integer");
  if (file.bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (file.bytes.byteLength > policy.maxBytes) return { ok: false, reason: "too_large" };
  const extension = fileExtension(file.name);
  if (!extension) return { ok: false, reason: "bad_name" };
  const type = sniffType(file.bytes);
  if (!type || !policy.allowed.includes(type)) return { ok: false, reason: "unsupported_type" };
  if (!extensions[type].includes(extension)) return { ok: false, reason: "extension_mismatch" };
  const text = latin1Lower(file.bytes);
  if (markupMarkers.some((marker) => text.includes(marker))) return { ok: false, reason: "embedded_markup" };
  if (type === "pdf" && hasPdfActiveContent(text)) return { ok: false, reason: "active_content" };
  return { ok: true, type, mimeType: mimeTypes[type] };
}

const prefixSegment = /^[a-z0-9][a-z0-9_-]{0,63}$/;

// Stored names are random; a user-supplied name never reaches storage, so it
// cannot collide, traverse or be guessed. Prefix segments (owner id, kind)
// are checked so they cannot add "../" either.
export function randomObjectKey(type: FileType, prefix: readonly string[] = []): string {
  for (const segment of prefix) {
    if (!prefixSegment.test(segment)) throw new RangeError(`Invalid key segment: ${JSON.stringify(segment)}`);
  }
  return [...prefix, `${crypto.randomUUID()}.${extensions[type][0]}`].join("/");
}

// RFC 6266 / 5987: an ASCII fallback for old clients plus a UTF-8 filename*.
// Quotes, backslashes and CR/LF are removed so the header cannot be split.
function contentDisposition(kind: "inline" | "attachment", filename: string | undefined): string {
  if (filename === undefined) return kind;
  const cleaned = filename.replace(/[\p{C}\u2028\u2029"\\/:*?<>|]/gu, "_").slice(0, 200) || "download";
  const fallback = cleaned.replace(/[^\x20-\x7e]/g, "_");
  const encoded = encodeURIComponent(cleaned).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export interface DownloadOptions {
  type: FileType;
  // Shown to the person saving the file; never used to pick the content type.
  filename?: string;
  // Images may display inline; PDFs always download, so their scripts never
  // run in this origin's viewer.
  inline?: boolean;
}

export function downloadHeaders(options: DownloadOptions): Record<string, string> {
  const inline = options.inline === true && options.type !== "pdf";
  return {
    "Content-Type": mimeTypes[options.type],
    "Content-Disposition": contentDisposition(inline ? "inline" : "attachment", options.filename),
    "X-Content-Type-Options": "nosniff",
    // If the file is ever opened as a document, it can run nothing and load nothing.
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
    // Private files must not sit in shared caches between users.
    "Cache-Control": "private, no-store",
  };
}
