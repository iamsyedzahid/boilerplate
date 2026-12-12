import { z } from "zod";

// Keys that reach an object's prototype when assigned; never valid field names.
const pollutionKeys: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

export function isPollutionKey(key: string): boolean {
  return pollutionKeys.has(key);
}

// C0/C1 controls, bidi overrides and zero-width characters hide or reorder
// text ("invoice\u202efdp.exe"), so single-line fields refuse them all.
const singleLineForbidden = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
// Multi-line fields keep tab and newline; carriage returns are normalised to \n first.
const multiLineForbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cf}\u2028\u2029]/u;

export interface TextOptions {
  min?: number;
  multiline?: boolean;
}

// Every string has an upper bound: an unbounded field lets one request make
// the server allocate, store and index megabytes. NFC makes visually equal
// strings compare equal, so an accented letter typed two ways cannot create look-alike names.
export function boundedText(max: number, options: TextOptions = {}) {
  const { min = 0, multiline = false } = options;
  const forbidden = multiline ? multiLineForbidden : singleLineForbidden;
  return z
    .string()
    .max(max * 4)
    .transform((value) => {
      const normalised = value.normalize("NFC").trim();
      return multiline ? normalised.replace(/\r\n?/g, "\n") : normalised;
    })
    .pipe(
      z
        .string()
        .min(min)
        .max(max)
        .refine((value) => !forbidden.test(value), { message: "Contains control or invisible characters" }),
    );
}

// 254 is the longest address SMTP can deliver (RFC 5321 path limit minus brackets).
export const emailAddress = z
  .string()
  .max(320)
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.email().max(254));

export const uuid = z.uuid();

// Form fields arrive as strings; coercion is explicit and bounded so "1e999"
// or "0x10" never become Infinity or 16.
export function boundedInt(min: number, max: number) {
  return z
    .string()
    .regex(/^-?\d{1,15}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
}

export const MAX_JSON_BYTES = 1024 * 1024;

export interface JsonOptions {
  maxLength?: number;
}

// JSON.parse keeps "__proto__" as an own key; spreading or merging the result
// later would set the prototype, so such payloads are rejected at any depth.
export function parseJsonSafe(text: string, options: JsonOptions = {}): unknown {
  const { maxLength = MAX_JSON_BYTES } = options;
  if (text.length > maxLength) throw new SyntaxError("JSON input is too long");
  return JSON.parse(text, (key, value: unknown) => {
    if (isPollutionKey(key)) throw new SyntaxError("Forbidden key in JSON input");
    return value;
  });
}

export function parseJsonWith<T extends z.ZodType>(schema: T, text: string, options: JsonOptions = {}): z.infer<T> | null {
  let data: unknown;
  try {
    data = parseJsonSafe(text, options);
  } catch {
    return null;
  }
  const result = schema.safeParse(data);
  return result.success ? result.data : null;
}

// The DOM lib's FormDataEntryValue, derived so this file also checks without "dom".
export type FormValue = NonNullable<ReturnType<FormData["get"]>>;

export interface FormOptions {
  // Frameworks add their own fields (Next.js server actions add "$ACTION_*");
  // those are framework data, not user input, and are skipped rather than refused.
  ignoreKeyPrefixes?: readonly string[];
}

// FormData allows repeated and prototype-polluting keys; both are refused so a
// schema only ever sees one plain value per field. The result has no prototype.
export function formToObject(form: FormData, options: FormOptions = {}): Record<string, FormValue> | null {
  const { ignoreKeyPrefixes = [] } = options;
  const fields: Record<string, FormValue> = Object.create(null) as Record<string, FormValue>;
  for (const [key, value] of form.entries()) {
    if (ignoreKeyPrefixes.some((prefix) => key.startsWith(prefix))) continue;
    if (isPollutionKey(key) || Object.hasOwn(fields, key)) return null;
    fields[key] = value;
  }
  return fields;
}

export function parseForm<T extends z.ZodType>(schema: T, form: FormData, options: FormOptions = {}): z.infer<T> | null {
  const fields = formToObject(form, options);
  if (!fields) return null;
  const result = schema.safeParse(fields);
  return result.success ? result.data : null;
}
