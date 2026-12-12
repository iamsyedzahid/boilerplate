import sharp from "sharp";
import { AVATAR_INPUT_TYPES, AVATAR_MAX_BYTES, AVATAR_SIZE } from "@app/shared/upload";
import { GuardError } from "./http";

type InputType = (typeof AVATAR_INPUT_TYPES)[number];

const startsWith = (bytes: Uint8Array, signature: readonly number[], at = 0) =>
  signature.every((byte, index) => bytes[at + index] === byte);

/** The format named by the file's first bytes; the name and declared type are never trusted. */
export function sniffImage(bytes: Uint8Array): InputType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // RIFF....WEBP
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return "image/webp";
  return null;
}

// Markup that makes a valid image also parse as a page or script (a polyglot). Re-encoding drops it
// anyway; refusing it outright stops the attempt being stored or logged as a normal upload.
const MARKUP = /<(?:script|html|svg|body|iframe|object|embed|\?xml|!doctype)/i;

export function containsMarkup(bytes: Uint8Array) {
  return MARKUP.test(Buffer.from(bytes).toString("latin1"));
}

/** One name and one image extension: "photo.png.exe" or "x.php.jpg" are refused. */
export function isAllowedFileName(name: string) {
  return name.length <= 255 && /^[^./\\]+\.(?:png|jpe?g|webp)$/i.test(name);
}

/**
 * Checks raw bytes and returns a fresh WebP. Decoding to pixels and encoding again leaves behind
 * anything that is not image data: EXIF and GPS metadata, ICC tricks and appended payloads.
 */
export async function reencodeAvatar(bytes: Uint8Array, fileName: string) {
  if (bytes.byteLength === 0 || bytes.byteLength > AVATAR_MAX_BYTES)
    throw new GuardError("invalid");
  if (!isAllowedFileName(fileName) || !sniffImage(bytes) || containsMarkup(bytes))
    throw new GuardError("invalid");
  try {
    return await sharp(bytes, { failOn: "error", limitInputPixels: 50_000_000 })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch (error) {
    // A file whose header looks right but whose data does not decode is refused, not stored.
    console.error(error);
    throw new GuardError("invalid");
  }
}

// Multipart framing around the file is well under this.
const MULTIPART_OVERHEAD = 16 * 1024;

/** Reads the single `file` field of a multipart upload, refusing oversized bodies before reading. */
export async function prepareAvatar(request: Request) {
  const length = Number(request.headers.get("content-length"));
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data"))
    throw new GuardError("invalid");
  if (!Number.isFinite(length) || length <= 0 || length > AVATAR_MAX_BYTES + MULTIPART_OVERHEAD)
    throw new GuardError("invalid");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || [...(form?.keys() ?? [])].length !== 1)
    throw new GuardError("invalid");
  return reencodeAvatar(new Uint8Array(await file.arrayBuffer()), file.name);
}
