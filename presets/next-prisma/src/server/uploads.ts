import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { serverEnv } from "@/env/server";

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const AVATAR_SIZE = 512;
// Decoding cost grows with pixels, not bytes; a tiny file can claim a huge canvas.
const MAX_INPUT_PIXELS = 4096 * 4096;

export type ImageType = "png" | "jpeg" | "webp";

export type UploadCheck =
  | { ok: true; type: ImageType }
  | { ok: false; reason: "too_large" | "empty" | "bad_name" | "unsupported_type" | "embedded_markup" | "extension_mismatch" };

const extensions: Record<ImageType, ReadonlySet<string>> = {
  png: new Set(["png"]),
  jpeg: new Set(["jpg", "jpeg"]),
  webp: new Set(["webp"]),
};

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

// The type comes from the file's leading bytes only. The extension and the
// browser's MIME type are attacker-controlled and are never trusted.
export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return null;
}

// Markup or script inside an image is a polyglot: harmless as an image, but
// dangerous if any server or browser ever treats the file as text.
const markupMarkers = ["<?php", "<script", "<html", "<svg", "<!doctype", "<iframe", "<body"];

function containsMarkup(bytes: Uint8Array): boolean {
  const text = Buffer.from(bytes).toString("latin1").toLowerCase();
  return markupMarkers.some((marker) => text.includes(marker));
}

// One dot, a known image extension, and nothing that could be read as a path.
// "avatar.png.exe" and "avatar.php.png" both fail here.
function fileExtension(name: string): string | null {
  if (name.length === 0 || name.length > 255) return null;
  if (/[\u0000-\u001f\u007f/\\:]/.test(name)) return null;
  const parts = name.split(".");
  if (parts.length !== 2 || !parts[0]) return null;
  return parts[1]?.toLowerCase() ?? null;
}

export function inspectUpload(file: { name: string; bytes: Uint8Array }): UploadCheck {
  if (file.bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (file.bytes.byteLength > MAX_UPLOAD_BYTES) return { ok: false, reason: "too_large" };
  const extension = fileExtension(file.name);
  if (!extension) return { ok: false, reason: "bad_name" };
  const type = detectImageType(file.bytes);
  if (!type) return { ok: false, reason: "unsupported_type" };
  if (!extensions[type].has(extension)) return { ok: false, reason: "extension_mismatch" };
  if (containsMarkup(file.bytes)) return { ok: false, reason: "embedded_markup" };
  return { ok: true, type };
}

// Decoding to pixels and encoding a new file drops every chunk, comment and
// metadata block (EXIF, GPS, ICC text), so anything smuggled in the original is gone.
export async function reencodeAvatar(bytes: Uint8Array): Promise<Buffer> {
  return sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
    .rotate()
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" })
    .webp({ quality: 85 })
    .toBuffer();
}

// Stored names are server-generated uuids; a user-supplied name never reaches the disk.
export const avatarKeySchema = z.uuid();

function uploadRoot(): string {
  // Runtime data, not app code: keeps Next.js file tracing from bundling the whole project.
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), serverEnv().UPLOAD_DIR, "avatars");
}

// Keys are validated as uuids, and the resolved path is checked again so a
// future change to the key format still cannot escape the upload directory.
export function avatarFilePath(root: string, key: string): string | null {
  if (!avatarKeySchema.safeParse(key).success) return null;
  const resolved = path.resolve(root, `${key}.webp`);
  return path.dirname(resolved) === path.resolve(root) ? resolved : null;
}

export async function writeAvatar(image: Buffer, root: string = uploadRoot()): Promise<string> {
  const key = randomUUID();
  const file = avatarFilePath(root, key);
  if (!file) throw new Error("Generated avatar key did not resolve inside the upload directory");
  await mkdir(root, { recursive: true });
  // wx refuses to overwrite, so a key collision can never replace someone else's file.
  await writeFile(file, image, { flag: "wx", mode: 0o600 });
  return key;
}

export async function readAvatar(key: string, root: string = uploadRoot()): Promise<Buffer | null> {
  const file = avatarFilePath(root, key);
  if (!file) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteAvatar(key: string, root: string = uploadRoot()): Promise<void> {
  const file = avatarFilePath(root, key);
  if (file) await rm(file, { force: true });
}
