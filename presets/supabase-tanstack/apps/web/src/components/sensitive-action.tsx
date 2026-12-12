import { useState } from "react";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { ApiError } from "@/lib/api";
import { AccountForm } from "./account-form";
import { MfaChallenge } from "./mfa-challenge";
import { Notice } from "./ui";

type Step = { action: () => Promise<void>; ask: "password" | "code" };

/**
 * Runs an action the server guards with requireRecentSignIn. When the server answers
 * reauth_required the shared account form asks for the password inline; when it answers
 * mfa_required (a fresh password sign-in is aal1) the authenticator code is asked next. The action
 * then reruns.
 */
export function useSensitiveAction(email: string | undefined) {
  const [pending, setPending] = useState<Step | null>(null);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<void>) {
    setError(undefined);
    try {
      await action();
      setPending(null);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "reauth_required")
        setPending({ action, ask: "password" });
      else if (caught instanceof ApiError && caught.code === "mfa_required")
        setPending({ action, ask: "code" });
      else {
        setPending(null);
        setError(caught instanceof ApiError ? caught.message : ERROR_MESSAGES.server_error);
      }
      if (!(caught instanceof ApiError)) console.error(caught);
    }
  }

  const prompt = pending ? (
    <div className="grid gap-3 rounded-md border border-border p-4">
      {pending.ask === "password" ? (
        <>
          <Notice>{ERROR_MESSAGES.reauth_required}</Notice>
          <AccountForm mode="sign-in" lockedEmail={email} onDone={() => void run(pending.action)} />
        </>
      ) : (
        <>
          <Notice>{ERROR_MESSAGES.mfa_required}</Notice>
          <MfaChallenge onDone={() => void run(pending.action)} />
        </>
      )}
    </div>
  ) : error ? (
    <Notice tone="error">{error}</Notice>
  ) : null;

  return { run, prompt };
}
