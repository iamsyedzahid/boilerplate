import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { inspectUpload, sniffType } from "../src/uploads";
import { reencodeImage } from "../src/uploads-sharp";

async function pngWithPayload(): Promise<Uint8Array> {
  const image = await sharp({ create: { width: 64, height: 32, channels: 3, background: "#336699" } })
    .withMetadata({ exif: { IFD0: { ImageDescription: "<script>alert(1)</script>" } } })
    .png()
    .toBuffer();
  const tail = new TextEncoder().encode("<?php system($_GET['c']); ?>");
  const polyglot = new Uint8Array(image.length + tail.length);
  polyglot.set(image);
  polyglot.set(tail, image.length);
  return polyglot;
}

describe("reencodeImage", () => {
  it("removes metadata and appended payloads", async () => {
    const input = await pngWithPayload();
    expect(inspectUpload({ name: "a.png", bytes: input }, { maxBytes: 1 << 20, allowed: ["png"] })).toEqual({ ok: false, reason: "embedded_markup" });
    const output = await reencodeImage(input, { maxInputPixels: 4096 * 4096, width: 32, height: 32 });
    expect(sniffType(output)).toBe("webp");
    expect(inspectUpload({ name: "a.webp", bytes: output }, { maxBytes: 1 << 20, allowed: ["webp"] })).toMatchObject({ ok: true });
    const metadata = await sharp(output).metadata();
    expect(metadata.exif).toBeUndefined();
    expect(metadata.width).toBe(32);
    expect(metadata.height).toBe(16);
  });

  it("refuses images over the pixel limit before decoding them", async () => {
    const big = await sharp({ create: { width: 2000, height: 2000, channels: 3, background: "#000" } }).png().toBuffer();
    await expect(reencodeImage(big, { maxInputPixels: 1000 * 1000, width: 100, height: 100 })).rejects.toThrow(/pixel limit/i);
  });

  it("refuses bytes that are not an image", async () => {
    await expect(reencodeImage(new TextEncoder().encode("<svg onload=alert(1)>"), { maxInputPixels: 1e6, width: 10, height: 10 })).rejects.toThrow();
  });

  it("refuses a truncated image", async () => {
    const image = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#123456" } }).jpeg().toBuffer();
    await expect(reencodeImage(image.subarray(0, image.length / 2), { maxInputPixels: 1e6, width: 10, height: 10 })).rejects.toThrow();
  });
});
