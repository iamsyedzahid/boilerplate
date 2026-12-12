import { describe, expect, it } from "vitest";
import { downloadHeaders, fileExtension, inspectUpload, randomObjectKey, sniffType, type UploadPolicy } from "../src/uploads";

const encoder = new TextEncoder();
const bytes = (...parts: (number[] | string)[]) => new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...encoder.encode(part)] : part)));

const png = (body = "") => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0, 0, 0, 13], "IHDR", body);
const jpeg = (body = "") => bytes([0xff, 0xd8, 0xff, 0xe0], "JFIF", body);
const webp = (body = "") => bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ", body);
const gif = (body = "") => bytes("GIF89a", [1, 0, 1, 0], body);
const pdf = (body = "") => bytes("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n", body, "\n%%EOF");

const images: UploadPolicy = { maxBytes: 1024, allowed: ["png", "jpeg", "webp", "gif"] };
const everything: UploadPolicy = { maxBytes: 4096, allowed: ["png", "jpeg", "webp", "gif", "pdf"] };

describe("sniffType", () => {
  it.each([
    ["png", png()],
    ["jpeg", jpeg()],
    ["webp", webp()],
    ["gif", gif()],
    ["gif", bytes("GIF87a")],
    ["pdf", pdf()],
  ])("detects %s", (type, data) => {
    expect(sniffType(data)).toBe(type);
  });

  it.each([
    ["SVG", bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ["HTML", bytes("<!doctype html><script>alert(1)</script>")],
    ["Windows executable", bytes("MZ", [0x90, 0, 3, 0])],
    ["ELF", bytes([0x7f], "ELF")],
    ["ZIP", bytes("PK", [3, 4])],
    ["RIFF that is not WebP", bytes("RIFF", [0, 0, 0, 0], "WAVE")],
    ["truncated PNG signature", bytes([0x89, 0x50, 0x4e, 0x47])],
    ["PDF header after junk", bytes("junk%PDF-1.7")],
    ["empty", new Uint8Array()],
    ["BOM then PNG", bytes([0xef, 0xbb, 0xbf, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ])("refuses %s", (_label, data) => {
    expect(sniffType(data)).toBeNull();
  });
});

describe("fileExtension", () => {
  it.each([
    ["photo.png", "png"],
    ["Photo.JPEG", "jpeg"],
    ["caf\u00e9.webp", "webp"],
    ["my photo (1).gif", "gif"],
  ])("accepts %j", (name, extension) => {
    expect(fileExtension(name)).toBe(extension);
  });

  it.each([
    ["double extension", "photo.png.exe"],
    ["hidden script extension", "photo.php.png"],
    ["no extension", "photo"],
    ["dot file", ".png"],
    ["only dots", "..png"],
    ["traversal", "../../etc/passwd.png"],
    ["windows traversal", "..\\..\\boot.png"],
    ["absolute path", "/etc/photo.png"],
    ["drive letter", "C:photo.png"],
    ["NUL truncation", "photo.php\u0000.png"],
    ["newline", "photo\n.png"],
    ["right-to-left override", "photo\u202egnp.exe"],
    ["zero-width space", "pho\u200bto.png"],
    ["trailing dot", "photo.png."],
    ["trailing space", "photo.png "],
    ["leading space", " photo.png"],
    ["windows device name", "CON.png"],
    ["windows device name lower", "nul.png"],
    ["windows device with superscript", "COM\u00b9.png"],
    ["alternate data stream", "photo.png:evil.exe"],
    ["wildcard", "photo*.png"],
    ["pipe", "photo|x.png"],
    ["fullwidth extension", "photo.\uff50ng"],
    ["unnormalised", "cafe\u0301.png"],
    ["too long", `${"a".repeat(252)}.png`],
    ["empty", ""],
  ])("refuses %s", (_label, name) => {
    expect(fileExtension(name)).toBeNull();
  });
});

describe("inspectUpload", () => {
  it.each([
    ["photo.png", png(), "png", "image/png"],
    ["photo.jpg", jpeg(), "jpeg", "image/jpeg"],
    ["photo.jpeg", jpeg(), "jpeg", "image/jpeg"],
    ["photo.webp", webp(), "webp", "image/webp"],
    ["photo.gif", gif(), "gif", "image/gif"],
  ])("accepts %s", (name, data, type, mimeType) => {
    expect(inspectUpload({ name, bytes: data }, images)).toEqual({ ok: true, type, mimeType });
  });

  it("accepts a plain PDF when PDFs are allowed", () => {
    expect(inspectUpload({ name: "report.pdf", bytes: pdf() }, everything)).toMatchObject({ ok: true, type: "pdf" });
  });

  it.each([
    ["empty", "a.png", new Uint8Array(), "empty"],
    ["oversized", "a.png", png("x".repeat(2000)), "too_large"],
    ["PNG named .png.exe", "a.png.exe", png(), "bad_name"],
    ["PNG named .exe", "a.exe", png(), "extension_mismatch"],
    ["PNG named .jpg", "a.jpg", png(), "extension_mismatch"],
    ["JPEG named .png", "a.png", jpeg(), "extension_mismatch"],
    ["SVG named .png", "a.png", bytes("<svg onload=alert(1)>"), "unsupported_type"],
    ["SVG named .svg", "a.svg", bytes("<svg></svg>"), "unsupported_type"],
    ["HTML named .gif", "a.gif", bytes("<html><script>alert(1)</script>"), "unsupported_type"],
    ["PDF when only images are allowed", "a.pdf", pdf(), "unsupported_type"],
    ["PNG with <script>", "a.png", png("<script>alert(1)</script>"), "embedded_markup"],
    ["PNG with upper-case <SCRIPT>", "a.png", png("<ScRiPt>alert(1)</ScRiPt>"), "embedded_markup"],
    ["PNG with <?php", "a.png", png("<?php system($_GET['c']); ?>"), "embedded_markup"],
    ["JPEG with <?PHP in a comment", "a.jpg", jpeg("<?PHP echo 1; ?>"), "embedded_markup"],
    ["GIF with <svg", "a.gif", gif("<svg onload=alert(1)>"), "embedded_markup"],
    ["GIFAR-style HTML tail", "a.gif", gif("<!DOCTYPE html><body>"), "embedded_markup"],
    ["WebP with iframe", "a.webp", webp("<iframe src=//evil.example>"), "embedded_markup"],
    ["PNG with javascript: URL", "a.png", png("JavaScript:alert(1)"), "embedded_markup"],
    ["PNG with <embed", "a.png", png("<embed src=x>"), "embedded_markup"],
  ])("refuses %s", (_label, name, data, reason) => {
    expect(inspectUpload({ name, bytes: data }, images)).toEqual({ ok: false, reason });
  });

  it.each([
    ["/JavaScript", "<< /S /JavaScript /JS (app.alert(1)) >>"],
    ["hex-escaped /JavaScript", "<< /S /J#61vaScript >>"],
    ["fully hex-escaped /JS", "<< /#4A#53 (x) >>"],
    ["/Launch", "<< /S /Launch /F (cmd.exe) >>"],
    ["/OpenAction", "<< /OpenAction 5 0 R >>"],
    ["/AA", "<< /AA << /O 6 0 R >> >>"],
    ["/EmbeddedFile", "<< /Type /EmbeddedFile >>"],
    ["/XFA", "<< /XFA 7 0 R >>"],
    ["/RichMedia", "<< /Subtype /RichMedia >>"],
    ["HTML polyglot", "<html><script>alert(1)</script></html>"],
  ])("refuses PDF with %s", (_label, body) => {
    const result = inspectUpload({ name: "doc.pdf", bytes: pdf(body) }, everything);
    expect(result.ok).toBe(false);
  });

  it("ignores look-alike PDF names and bytes inside streams", () => {
    const body = "<< /Length 20 /JSX 1 /Aardvark 2 >>\nstream\n/JS /AA random bytes\nendstream";
    expect(inspectUpload({ name: "doc.pdf", bytes: pdf(body) }, everything)).toMatchObject({ ok: true });
  });

  it("refuses a policy without a size limit", () => {
    expect(() => inspectUpload({ name: "a.png", bytes: png() }, { maxBytes: 0, allowed: ["png"] })).toThrow(RangeError);
  });

  it("scans large files without stack overflow", () => {
    const large = new Uint8Array(3 * 1024 * 1024);
    large.set(png());
    large.set(encoder.encode("<script>"), large.length - 10);
    expect(inspectUpload({ name: "a.png", bytes: large }, { maxBytes: large.length, allowed: ["png"] })).toEqual({ ok: false, reason: "embedded_markup" });
  });

  it("finds markup split across scan chunk boundaries", () => {
    const large = new Uint8Array(0x8000 * 2);
    large.set(png());
    large.set(encoder.encode("<script>"), 0x8000 - 4);
    expect(inspectUpload({ name: "a.png", bytes: large }, { maxBytes: large.length, allowed: ["png"] })).toEqual({ ok: false, reason: "embedded_markup" });
  });
});

describe("randomObjectKey", () => {
  it("builds owner-prefixed random keys with the canonical extension", () => {
    const key = randomObjectKey("jpeg", ["user-123", "avatars"]);
    expect(key).toMatch(/^user-123\/avatars\/[0-9a-f-]{36}\.jpg$/);
    expect(randomObjectKey("png")).not.toBe(randomObjectKey("png"));
  });

  it.each(["..", ".", "", "a/b", "A", "a\\b", "a%2f", "-a", "a".repeat(65)])("refuses segment %j", (segment) => {
    expect(() => randomObjectKey("png", [segment])).toThrow(RangeError);
  });
});

describe("downloadHeaders", () => {
  it("serves images inline only when asked, with the sniffed type", () => {
    expect(downloadHeaders({ type: "png", inline: true })).toMatchObject({
      "Content-Type": "image/png",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    expect(downloadHeaders({ type: "png" })["Content-Disposition"]).toBe("attachment");
  });

  it("always downloads PDFs and sandboxes them", () => {
    const headers = downloadHeaders({ type: "pdf", inline: true });
    expect(headers["Content-Disposition"]).toBe("attachment");
    expect(headers["Content-Security-Policy"]).toContain("sandbox");
  });

  it("encodes the filename and strips header-splitting characters", () => {
    const headers = downloadHeaders({ type: "pdf", filename: 'r\u00e9sum\u00e9 "final"\r\nSet-Cookie: a=b.pdf' });
    const disposition = headers["Content-Disposition"] ?? "";
    expect(disposition).not.toMatch(/[\r\n]/);
    expect(disposition).toBe(`attachment; filename="r_sum_ _final___Set-Cookie_ a=b.pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9%20_final___Set-Cookie_%20a%3Db.pdf`);
    expect(() => new Headers(headers)).not.toThrow();
  });

  it("strips path separators and bidi overrides from filenames", () => {
    const disposition = downloadHeaders({ type: "png", filename: "../../x\u202egnp.exe" })["Content-Disposition"] ?? "";
    expect(disposition).not.toContain("/");
    expect(disposition).not.toContain("\u202e");
  });
});
