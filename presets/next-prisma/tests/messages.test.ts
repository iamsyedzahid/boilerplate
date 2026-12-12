import { describe, expect, it } from "vitest";
import { authErrorMessage, userMessages } from "@/lib/messages";

describe("authErrorMessage", () => {
  it("maps rate limiting by status", () => {
    expect(authErrorMessage({ status: 429 })).toBe(userMessages.rateLimited);
  });

  it("maps known codes to neutral wording", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(userMessages.invalidCredentials);
    expect(authErrorMessage({ code: "ACCOUNT_SUSPENDED" })).toBe(userMessages.suspended);
    expect(authErrorMessage({ code: "REAUTH_REQUIRED" })).toBe(userMessages.reauthRequired);
    expect(authErrorMessage({ code: "SESSION_NOT_FRESH" })).toBe(userMessages.reauthRequired);
  });

  it("never echoes unknown server text", () => {
    expect(authErrorMessage({ code: "SOME_INTERNAL_FAILURE" })).toBe(userMessages.generic);
    expect(authErrorMessage(null)).toBe(userMessages.generic);
  });
});
