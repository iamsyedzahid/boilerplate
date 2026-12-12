import sharp from "sharp";

// Separate from uploads.ts so projects without image re-encoding never install
// sharp (a native dependency that does not run at the edge).

export interface ReencodeOptions {
  // Decoding cost grows with pixels, not bytes: a 1 KiB file can claim a
  // 50 000 x 50 000 canvas and exhaust memory.
  maxInputPixels: number;
  width: number;
  height: number;
  fit?: "cover" | "inside";
  quality?: number;
}

// Decoding to pixels and encoding a new file drops every chunk, comment and
// metadata block (EXIF with GPS, ICC text, appended data), so anything the
// byte scan missed is gone. Animated input keeps only its first frame.
export async function reencodeImage(bytes: Uint8Array, options: ReencodeOptions): Promise<Uint8Array> {
  const { maxInputPixels, width, height, fit = "inside", quality = 85 } = options;
  const output = await sharp(bytes, { limitInputPixels: maxInputPixels, failOn: "error" })
    // Applies the EXIF orientation before the metadata that carried it is dropped.
    .rotate()
    .resize(width, height, { fit, withoutEnlargement: fit === "inside" })
    .webp({ quality })
    .toBuffer();
  return new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
}
