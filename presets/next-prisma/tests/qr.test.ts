import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { qrPath } from "@/lib/qr";

const uri = "otpauth://totp/Starter:person%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Starter";

describe("qrPath", () => {
  it("draws one square per dark module of the encoded URI", () => {
    const { modules } = QRCode.create(uri, { errorCorrectionLevel: "M" });
    const dark = Array.from(modules.data).filter(Boolean).length;
    const { size, path } = qrPath(uri);
    expect(size).toBe(modules.size);
    expect(path.match(/M/g)).toHaveLength(dark);
  });

  it("is a pure local computation (no URL in the output)", () => {
    const { path } = qrPath(uri);
    expect(path).toMatch(/^(M\d+ \d+h1v1h-1z)+$/);
  });
});
