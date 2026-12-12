import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AVATAR_MAX_BYTES } from "@app/shared/upload";
import { isAllowedFileName, prepareAvatar, reencodeAvatar, sniffImage } from "./avatar";

const png = () =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: "#336699" } })
    .withExif({ IFD0: { Artist: "secret-location" } })
    .png()
    .toBuffer();

const bytes = (text: string) => new TextEncoder().encode(text);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("sniffImage", () => {
  it("names formats by their first bytes", async () => {
    expect(sniffImage(await png())).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(bytes("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(bytes("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("isAllowedFileName", () => {
  it("accepts one image extension", () => {
    expect(isAllowedFileName("me.JPG")).toBe(true);
  });
  it.each(["photo.png.exe", "x.php.png", "photo.svg", "photo.html", "photo", "../a.png", ".png"])(
    "refuses %s",
    (name) => expect(isAllowedFileName(name)).toBe(false),
  );
});

describe("reencodeAvatar", () => {
  it("returns a fresh square WebP without the original metadata", async () => {
    const out = await reencodeAvatar(await png(), "me.png");
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([512, 512]);
    expect(meta.exif).toBeUndefined();
    expect(Buffer.from(out).toString("latin1")).not.toContain("secret-location");
  });

  it("refuses a fake PNG whose body is HTML and script", async () => {
    const fake = new Uint8Array([
      ...PNG_SIGNATURE,
      ...bytes("<html><script>alert(document.cookie)</script></html>"),
    ]);
    await expect(reencodeAvatar(fake, "me.png")).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses a real PNG with HTML appended (a polyglot)", async () => {
    const polyglot = new Uint8Array([...(await png()), ...bytes("<script>alert(1)</script>")]);
    await expect(reencodeAvatar(polyglot, "me.png")).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses a double extension even when the bytes are a real PNG", async () => {
    await expect(reencodeAvatar(await png(), "me.png.exe")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("refuses an SVG with script, whatever it is called", async () => {
    const svg = bytes(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);
    await expect(reencodeAvatar(svg, "me.png")).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses a file over the size limit", async () => {
    const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
    big.set(PNG_SIGNATURE);
    await expect(reencodeAvatar(big, "me.png")).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses a PNG header on data that does not decode", async () => {
    const broken = new Uint8Array([...PNG_SIGNATURE, 1, 2, 3, 4, 5]);
    const original = console.error;
    console.error = () => undefined;
    await expect(reencodeAvatar(broken, "me.png")).rejects.toMatchObject({ code: "invalid" });
    console.error = original;
  });
});

describe("prepareAvatar", () => {
  const upload = (form: FormData, headers: Record<string, string> = {}) => {
    const request = new Request("http://app.test/api/account/avatar", {
      method: "POST",
      body: form,
    });
    return new Request(request, {
      headers: { ...Object.fromEntries(request.headers), ...headers },
    });
  };

  it("refuses a body declared larger than the limit before reading it", async () => {
    const form = new FormData();
    form.append("file", new File([await png()], "me.png"));
    await expect(
      prepareAvatar(upload(form, { "content-length": String(AVATAR_MAX_BYTES * 2) })),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses extra fields", async () => {
    const form = new FormData();
    form.append("file", new File([await png()], "me.png"));
    form.append("path", "someone-else/x.webp");
    await expect(prepareAvatar(upload(form, { "content-length": "4000" }))).rejects.toMatchObject({
      code: "invalid",
    });
  });
});
