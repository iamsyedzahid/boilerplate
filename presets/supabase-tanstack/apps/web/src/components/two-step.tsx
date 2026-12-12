import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Factor } from "@supabase/supabase-js";
import { totpCodeSchema } from "@app/shared/auth-rules";
import { authErrorMessage, ERROR_MESSAGES } from "@app/shared/errors";
import { supabase } from "@/lib/supabase";
import { Button, Field, Notice, Panel } from "./ui";

type Enrollment = { factorId: string; qr: string; secret: string };

/** TOTP enrol and remove. Auth itself requires an aal2 session to remove a verified factor. */
export function TwoStep() {
  const [factor, setFactor] = useState<Factor | null>();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    const { data, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) {
      console.error(listError);
      setError(ERROR_MESSAGES.unavailable);
      return;
    }
    setFactor(data.totp.find((f) => f.status === "verified") ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function start() {
    setError(undefined);
    // An abandoned earlier attempt leaves an unverified factor that would block a new one.
    const existing = await supabase.auth.mfa.listFactors();
    for (const stale of existing.data?.all.filter((f) => f.status === "unverified") ?? [])
      await supabase.auth.mfa.unenroll({ factorId: stale.id });
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp" });
    if (enrollError) setError(authErrorMessage(enrollError));
    else setEnrollment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!enrollment) return;
    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrollment.factorId,
      code: parsed.data,
    });
    if (verifyError) {
      setError(authErrorMessage(verifyError));
      return;
    }
    setEnrollment(undefined);
    setCode("");
    await load();
  }

  async function remove() {
    if (!factor) return;
    const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (removeError) setError(authErrorMessage(removeError));
    else await load();
  }

  return (
    <Panel title="Two-step verification">
      {factor === undefined ? (
        <Notice>Loading…</Notice>
      ) : factor ? (
        <div className="flex items-center justify-between gap-4">
          <Notice>On. You'll enter a code from your authenticator app when you sign in.</Notice>
          <Button variant="quiet" onClick={() => void remove()}>
            Turn off
          </Button>
        </div>
      ) : enrollment ? (
        <form className="grid gap-4" onSubmit={verify} noValidate>
          <img
            src={enrollment.qr}
            alt="QR code for your authenticator app"
            width={180}
            height={180}
            className="rounded bg-foreground p-2"
          />
          <p className="text-sm text-muted">
            Can't scan? Enter this key: <code className="break-all">{enrollment.secret}</code>
          </p>
          <Field
            label="Code from the app"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          />
          <Button type="submit">Turn on</Button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-4">
          <Notice>Off. Add an authenticator app to protect your account.</Notice>
          <Button onClick={() => void start()}>Set up</Button>
        </div>
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Panel>
  );
}
