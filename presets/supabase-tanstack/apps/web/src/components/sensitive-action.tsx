import { useState } from "react";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { ApiError } from "@/lib/api";
import { AccountForm } from "./account-form";
import { Notice } from "./ui";

/**
 * Runs an action the server guards with requireRecentSignIn. When the server answers
 * reauth_required, the shared account form asks for the password inline and the action reruns.
 */
export function useSensitiveAction(email: string | undefined) {
  const [pending, setPending] = useState<(() => Promise<void>) | null>(null);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<void>) {
    setError(undefined);
    try {
      await action();
      setPending(null);
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "reauth_required") setPending(() => action);
      else setError(caught instanceof ApiError ? caught.message : ERROR_MESSAGES.server_error);
      if (!(caught instanceof ApiError)) console.error(caught);
    }
  }

  const prompt = pending ? (
    <div className="grid gap-3 rounded-md border border-border p-4">
      <Notice>{ERROR_MESSAGES.reauth_required}</Notice>
      <AccountForm mode="sign-in" lockedEmail={email} onDone={() => void run(pending)} />
    </div>
  ) : error ? (
    <Notice tone="error">{error}</Notice>
  ) : null;

  return { run, prompt };
}
