import { useState, type FormEvent } from "react";
import { totpCodeSchema } from "@app/shared/auth-rules";
import { authErrorMessage, ERROR_MESSAGES } from "@app/shared/errors";
import { supabase } from "@/lib/supabase";
import { Button, Field, Notice } from "./ui";

/** Raises the session to aal2 with the person's verified authenticator. */
export function MfaChallenge({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setBusy(true);
    const factors = await supabase.auth.mfa.listFactors();
    const factor = factors.data?.totp.find((f) => f.status === "verified");
    if (!factor) {
      setBusy(false);
      setError(ERROR_MESSAGES.server_error);
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: parsed.data,
    });
    setBusy(false);
    if (verifyError) setError(authErrorMessage(verifyError));
    else onDone();
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <Field
        label="Authenticator code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button type="submit" disabled={busy}>
        Verify
      </Button>
    </form>
  );
}
