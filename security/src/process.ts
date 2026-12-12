// harvest-ignore: the only child process entry point; execFile with an allowlisted binary and an argument array, never a shell.
import { execFile } from "node:child_process";

// The one place a child process may start; the lint config bans
// child_process everywhere else. Prefer a library or a job worker over this.

export interface RunResult {
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  timeoutMs?: number;
  maxOutputBytes?: number;
  cwd?: string;
}

export class CommandRefusedError extends Error {
  override name = "CommandRefusedError";
}

function isAbsolute(file: string): boolean {
  return file.startsWith("/") || /^[A-Za-z]:[\\/]/.test(file);
}

// Wraps a request-derived value so it can only be a positional argument:
// "--output=/etc/passwd" or "-oProxyCommand=..." would otherwise be read as an option.
export function positional(value: string): string {
  if (value.startsWith("-")) throw new CommandRefusedError("Argument may not start with -");
  return value;
}

// Binaries are fixed at startup by name, as absolute paths, so neither PATH
// nor the request can choose what runs. Arguments are an array passed to
// execFile with shell: false, so ; | $() and quotes are plain characters.
export function commandRunner<const Name extends string>(binaries: Readonly<Record<Name, string>>) {
  for (const [name, file] of Object.entries<string>(binaries)) {
    if (!isAbsolute(file)) throw new CommandRefusedError(`${name}: binary must be an absolute path`);
    // Windows runs .bat and .cmd through cmd.exe even without shell: true.
    if (/\.(bat|cmd)$/i.test(file)) throw new CommandRefusedError(`${name}: batch files run through a shell`);
  }
  return function run(name: Name, args: readonly string[], options: RunOptions = {}): Promise<RunResult> {
    if (!Object.hasOwn(binaries, name)) return Promise.reject(new CommandRefusedError(`Not an allowed binary: ${String(name)}`));
    for (const arg of args) {
      if (typeof arg !== "string" || arg.includes("\0")) {
        return Promise.reject(new CommandRefusedError("Arguments must be strings without NUL bytes"));
      }
    }
    const { timeoutMs = 10_000, maxOutputBytes = 1024 * 1024, cwd } = options;
    return new Promise((resolve, reject) => {
      execFile(
        binaries[name],
        [...args],
        {
          shell: false,
          timeout: timeoutMs,
          maxBuffer: maxOutputBytes,
          windowsHide: true,
          // The child gets no secrets from this process's environment.
          env: {},
          encoding: "utf8",
          ...(cwd === undefined ? {} : { cwd }),
        },
        (error, stdout, stderr) => {
          if (error) reject(Object.assign(error, { stdout, stderr }));
          else resolve({ stdout, stderr });
        },
      );
    });
  };
}
