import QRCode from "qrcode";

export interface QrPath {
  size: number;
  path: string;
}

// Builds the QR symbol as one SVG path in this process, so the TOTP secret in
// the otpauth URI never leaves the browser for a third-party image service.
export function qrPath(text: string): QrPath {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  let path = "";
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  return { size: modules.size, path };
}
