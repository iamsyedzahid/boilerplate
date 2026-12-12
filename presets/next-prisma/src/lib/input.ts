import type { z } from "zod";

// Keys that change an object's prototype when assigned; never valid field names.
const pollutionKeys = new Set(["__proto__", "constructor", "prototype"]);

export function isPollutionKey(key: string): boolean {
  return pollutionKeys.has(key);
}

// FormData allows repeated and prototype-polluting keys; both are refused here
// so a schema only ever sees one plain value per field. Next.js adds $ACTION_*
// fields to progressively enhanced forms, which are framework data, not input.
export function formToObject(form: FormData): Record<string, FormDataEntryValue> | null {
  const fields: Record<string, FormDataEntryValue> = Object.create(null);
  for (const [key, value] of form.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (isPollutionKey(key) || Object.hasOwn(fields, key)) return null;
    fields[key] = value;
  }
  return fields;
}

export function parseForm<T extends z.ZodType>(schema: T, form: FormData): z.infer<T> | null {
  const fields = formToObject(form);
  if (!fields) return null;
  const result = schema.safeParse(fields);
  return result.success ? result.data : null;
}

// JSON.parse keeps "__proto__" as an own key; spreading or merging the result
// later would set the prototype, so such payloads are rejected outright.
export function parseJsonWithoutPollution(text: string): unknown {
  return JSON.parse(text, (key, value: unknown) => {
    if (isPollutionKey(key)) throw new SyntaxError("Forbidden key in JSON input");
    return value;
  });
}
