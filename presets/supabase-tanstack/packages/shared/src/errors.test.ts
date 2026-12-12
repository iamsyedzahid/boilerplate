import { describe, expect, it } from "vitest";
import { authErrorMessage, ERROR_CODES, ERROR_MESSAGES, ERROR_STATUS, isErrorCode } from "./errors";

describe("errors", () => {
  it("has words and a status for every code", () => {
    for (const code of ERROR_CODES) {
      expect(ERROR_MESSAGES[code]).toBeTruthy();
      expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
    }
  });
  it("recognises codes", () => {
    expect(isErrorCode("forbidden")).toBe(true);
    expect(isErrorCode("drop table")).toBe(false);
  });
  it("never reveals whether an account exists", () => {
    expect(authErrorMessage({ code: "user_not_found" })).toBe(
      authErrorMessage({ code: "invalid_credentials" }),
    );
  });
});
