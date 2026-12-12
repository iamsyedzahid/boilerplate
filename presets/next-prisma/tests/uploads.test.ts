import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  avatarFilePath,
  detectImageType,
  inspectUpload,
  readAvatar,
  reencodeAvatar,
  writeAvatar,
} from "@/server/uploads";

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const bytes = (...parts: (number[] | string | Uint8Array)[]) =>
  Buffer.concat(parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : Buffer.from(part))));

let realPng: Buffer;
let root: string;

beforeAll(async () => {
  realPng = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#3366cc" } }).png().toBuffer();
  root = await mkdtemp(path.join(tmpdir(), "uploads-test-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("inspectUpload", () => {
  it("accepts a real PNG named .png", () => {
    expect(inspectUpload({ name: "me.png", bytes: realPng })).toEqual({ ok: true, type: "png" });
  });

  it("rejects a fake PNG carrying PHP", () => {
    const file = bytes(pngSignature, "<?php system($_GET['c']); ?>");
    expect(inspectUpload({ name: "shell.png", bytes: file })).toEqual({ ok: false, reason: "embedded_markup" });
  });

  it("rejects a real PNG with HTML appended after the image data", () => {
    const file = bytes(realPng, "<html><script>alert(1)</script></html>");
    expect(inspectUpload({ name: "me.png", bytes: file })).toEqual({ ok: false, reason: "embedded_markup" });
  });

  it.each(["me.png.exe", "me.php.png", "me", ".png", "../me.png", "dir/me.png", "c:me.png", "me.png\u0000.jpg"])(
    "rejects the file name %j",
    (name) => {
      expect(inspectUpload({ name, bytes: realPng })).toEqual({ ok: false, reason: "bad_name" });
    },
  );

  it("rejects SVG with script, whatever it is called", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(inspectUpload({ name: "me.svg", bytes: svg })).toEqual({ ok: false, reason: "unsupported_type" });
    expect(inspectUpload({ name: "me.png", bytes: svg })).toEqual({ ok: false, reason: "unsupported_type" });
  });

  it("rejects HTML named as an image", () => {
    const html = Buffer.from("<!doctype html><script>alert(1)</script>");
    expect(inspectUpload({ name: "me.jpg", bytes: html })).toEqual({ ok: false, reason: "unsupported_type" });
  });

  it("rejects an extension that does not match the bytes", () => {
    expect(inspectUpload({ name: "me.jpg", bytes: realPng })).toEqual({ ok: false, reason: "extension_mismatch" });
  });

  it("rejects an oversized file", () => {
    const big = bytes(realPng, new Uint8Array(MAX_UPLOAD_BYTES));
    expect(inspectUpload({ name: "me.png", bytes: big })).toEqual({ ok: false, reason: "too_large" });
  });

  it("rejects an empty file", () => {
    expect(inspectUpload({ name: "me.png", bytes: new Uint8Array() })).toEqual({ ok: false, reason: "empty" });
  });
});

describe("detectImageType", () => {
  it("reads JPEG and WebP signatures", async () => {
    const jpeg = await sharp(realPng).jpeg().toBuffer();
    const webp = await sharp(realPng).webp().toBuffer();
    expect(detectImageType(jpeg)).toBe("jpeg");
    expect(detectImageType(webp)).toBe("webp");
  });
});

describe("reencodeAvatar", () => {
  it("strips metadata, so smuggled payloads are destroyed", async () => {
    const marker = "SMUGGLED-PAYLOAD-MARKER";
    const tagged = await sharp(realPng)
      .jpeg()
      .withExif({ IFD0: { ImageDescription: marker, Copyright: marker } })
      .toBuffer();
    expect(tagged.includes(marker)).toBe(true);

    const output = await reencodeAvatar(tagged);
    expect(output.includes(marker)).toBe(false);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(512);
  });

  it("fails on bytes that only look like an image", async () => {
    await expect(reencodeAvatar(bytes(pngSignature, "not really a png"))).rejects.toThrow();
  });
});

describe("avatar storage", () => {
  it("stores under a random uuid name and reads it back", async () => {
    const key = await writeAvatar(Buffer.from("image"), root);
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(await readdir(root)).toEqual([`${key}.webp`]);
    expect((await readAvatar(key, root))?.toString()).toBe("image");
  });

  it.each(["../../etc/passwd", "..%2F..%2Fetc%2Fpasswd", "/etc/passwd", "a/b", "", "00000000-0000-0000-0000-000000000000/../x"])(
    "makes path traversal impossible for key %j",
    async (key) => {
      expect(avatarFilePath(root, key)).toBeNull();
      expect(await readAvatar(key, root)).toBeNull();
    },
  );
});
