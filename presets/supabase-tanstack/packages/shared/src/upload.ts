/** Largest photo the server accepts before re-encoding. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

/** Formats accepted as input, recognised by their first bytes on the server, never by name or type. */
export const AVATAR_INPUT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Edge length of the stored square photo. */
export const AVATAR_SIZE = 512;
