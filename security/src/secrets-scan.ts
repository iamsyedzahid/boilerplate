import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Checks a built client bundle for secret names and values before deploy.
// Self-contained (no local imports) so Node can run it directly:
//   node --experimental-strip-types secrets-scan.ts <dir> NAME [NAME...]
// Values are read from this process's environment, so CI scans with the real
// production secrets without ever printing them.

export interface Finding {
  file: string;
  name: string;
  // "value" means the secret itself is in the bundle, not just its name.
  match: "name" | "value";
}

const scannedExtensions = new Set([".js", ".mjs", ".cjs", ".jsx", ".html", ".htm", ".css", ".map", ".json", ".txt", ".svg", ".xml", ".webmanifest"]);

// Short values ("1", "true", "dev") appear in any bundle by chance.
export const MIN_VALUE_LENGTH = 8;

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    // Symlinks are skipped so a link cannot pull files from outside the bundle into the scan.
    if (entry.isDirectory()) yield* walk(full);
    // harvest-ignore: picks build output files to scan, not an upload check.
    else if (entry.isFile() && scannedExtensions.has(path.extname(entry.name).toLowerCase())) yield full;
  }
}

export async function scanBundle(dir: string, secrets: Readonly<Record<string, string | undefined>>): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const name of Object.keys(secrets)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new RangeError(`Not an environment variable name: ${name}`);
  }
  const checks = Object.entries(secrets).map(([name, value]) => ({
    name,
    // Bundlers may emit a value JSON-escaped, so both forms are searched.
    values: value !== undefined && value.length >= MIN_VALUE_LENGTH ? [...new Set([value, JSON.stringify(value).slice(1, -1)])] : [],
  }));
  for await (const file of walk(dir)) {
    const text = await readFile(file, "utf8");
    const relative = path.relative(dir, file).split(path.sep).join("/");
    for (const check of checks) {
      if (check.values.some((value) => text.includes(value))) findings.push({ file: relative, name: check.name, match: "value" });
      else if (new RegExp(`\\b${check.name}\\b`).test(text)) findings.push({ file: relative, name: check.name, match: "name" });
    }
  }
  return findings;
}

async function main(argv: readonly string[]): Promise<number> {
  const [dir, ...names] = argv;
  if (!dir || names.length === 0) {
    console.error("Usage: secrets-scan <bundle-dir> SECRET_NAME [SECRET_NAME...]");
    return 2;
  }
  const missing = names.filter((name) => !process.env[name]);
  // A scan without the value only finds the name, so say which were name-only.
  if (missing.length) console.error(`Not set here, scanning for the name only: ${missing.join(", ")}`);
  const findings = await scanBundle(dir, Object.fromEntries(names.map((name) => [name, process.env[name]])));
  for (const finding of findings) console.error(`${finding.file}: ${finding.name} (${finding.match})`);
  if (findings.length) return 1;
  console.log(`No secrets found in ${dir}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
