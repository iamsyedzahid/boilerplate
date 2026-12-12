import { describe, expect, it } from "vitest";
import { CommandRefusedError, commandRunner, positional } from "../src/process";

const run = commandRunner({ node: process.execPath });
const echoArgs = "process.stdout.write(JSON.stringify(process.argv.slice(1)))";

describe("commandRunner", () => {
  it("passes arguments literally, with no shell interpretation", async () => {
    const hostile = ["a; echo pwned", "$(whoami)", "`id`", "| cat /etc/passwd", "&& del *", "'quoted'", '"double"', "%PATH%", "$HOME", "\n"];
    const { stdout } = await run("node", ["-e", echoArgs, "--", ...hostile]);
    expect(JSON.parse(stdout)).toEqual(hostile);
  });

  it("gives the child an empty environment", async () => {
    process.env["EXAMPLE_SECRET_FOR_TEST"] = "do-not-leak";
    const { stdout } = await run("node", ["-e", "process.stdout.write(String(process.env.EXAMPLE_SECRET_FOR_TEST))"]);
    delete process.env["EXAMPLE_SECRET_FOR_TEST"];
    expect(stdout).toBe("undefined");
  });

  it("refuses binaries outside the allowlist", async () => {
    await expect(run("sh" as "node", ["-c", "id"])).rejects.toThrow(CommandRefusedError);
    await expect(run("__proto__" as "node", [])).rejects.toThrow(CommandRefusedError);
    await expect(run("toString" as "node", [])).rejects.toThrow(CommandRefusedError);
  });

  it("refuses NUL bytes and non-string arguments", async () => {
    await expect(run("node", ["-e", "1\u0000"])).rejects.toThrow(CommandRefusedError);
    await expect(run("node", [1 as unknown as string])).rejects.toThrow(CommandRefusedError);
  });

  it("kills commands that run past the timeout", async () => {
    await expect(run("node", ["-e", "setTimeout(() => {}, 10000)"], { timeoutMs: 200 })).rejects.toMatchObject({ killed: true });
  });

  it("stops at the output limit", async () => {
    await expect(run("node", ["-e", "process.stdout.write('x'.repeat(10000))"], { maxOutputBytes: 100 })).rejects.toThrow(/maxBuffer/);
  });

  it("rejects with the exit code and output on failure", async () => {
    await expect(run("node", ["-e", "process.stderr.write('bad'); process.exit(3)"])).rejects.toMatchObject({ code: 3, stderr: "bad" });
  });

  it.each([["relative", "node"], ["PATH lookup", "bin/node"], ["batch file", "C:\\tools\\run.bat"], ["cmd file", "/opt/run.CMD"]])(
    "refuses %s binaries at setup",
    (_label, file) => {
      expect(() => commandRunner({ tool: file })).toThrow(CommandRefusedError);
    },
  );
});

describe("positional", () => {
  it("passes ordinary values through", () => {
    expect(positional("photo.png")).toBe("photo.png");
  });

  it.each(["-rf", "--output=/etc/passwd", "-oProxyCommand=id", "-"])("refuses option-like %j", (value) => {
    expect(() => positional(value)).toThrow(CommandRefusedError);
  });
});
