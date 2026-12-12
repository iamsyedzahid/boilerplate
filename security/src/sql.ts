// LIKE treats % and _ as wildcards even when the value is a bound parameter,
// so a search for "%" would match every row and "a%b%c%..." can force slow scans.
// Pair the result with an explicit ESCAPE clause: ILIKE $1 ESCAPE '\'.
export function escapeLike(value: string, escapeChar = "\\"): string {
  if (escapeChar.length !== 1 || escapeChar === "%" || escapeChar === "_") {
    throw new RangeError("escapeChar must be one character other than % and _");
  }
  let escaped = "";
  for (const char of value) {
    escaped += char === "%" || char === "_" || char === escapeChar ? escapeChar + char : char;
  }
  return escaped;
}

export function containsPattern(value: string, escapeChar = "\\"): string {
  return `%${escapeLike(value, escapeChar)}%`;
}

export function prefixPattern(value: string, escapeChar = "\\"): string {
  return `${escapeLike(value, escapeChar)}%`;
}

// Identifiers (columns, sort keys, table names) cannot be bound as parameters,
// so a request value is only ever used to pick one entry from a fixed list.
export function allowlisted<const T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

// Maps a request value to a fixed SQL fragment, e.g. { newest: "created_at desc, id desc" };
// the fragment comes from source code, never from the request.
export function allowlistedFragment<T extends Record<string, string>>(value: unknown, fragments: T): T[keyof T] | null {
  return typeof value === "string" && Object.hasOwn(fragments, value) ? (fragments[value] as T[keyof T]) : null;
}

const plainIdentifier = /^[a-z_][a-z0-9_]{0,62}$/;

// For identifiers that are already allowlisted but must be quoted (reserved
// words such as "user"). Anything outside lower-case snake_case is refused
// rather than escaped, so there is no quoting edge case to get wrong.
export function quoteIdentifier(name: string): string {
  if (!plainIdentifier.test(name)) throw new RangeError("Identifier must be lower-case snake_case, at most 63 characters");
  return `"${name}"`;
}
