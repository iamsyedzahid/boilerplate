import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Factor } from "@supabase/supabase-js";
import { totpCodeSchema } from "@app/shared/auth-rules";
import { authErrorMessage, ERROR_MESSAGES } from "@app/shared/errors";
import { isSvgDataUri } from "@app/shared/qr";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { useSensitiveAction } from "./sensitive-action";
import { Button, Field, Notice, Panel } from "./ui";

type Enrollment = { factorId: string; qr: string; secret: string };

/**
 * TOTP enrol and remove. Both go through /api/account/mfa, which requires a recent sign-in;
 * confirming the first code stays in the browser because it only proves the person has the app.
 */
export function TwoStep({ email }: { email: string | undefined }) {
  const [factor, setFactor] = useState<Factor | null>();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const { run, prompt } = useSensitiveAction(email);

  // State is set only once the list arrives, so the mount effect does not render twice in a row.
  const load = useCallback(
    () =>
      supabase.auth.mfa.listFactors().then(({ data, error: listError }) => {
        if (listError) {
          console.error(listError);
          setError(ERROR_MESSAGES.unavailable);
          return;
        }
        setFactor(data.totp.find((f) => f.status === "verified") ?? null);
      }),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  function start() {
    setError(undefined);
    void run(async () => {
      const next = await api<Enrollment>("/api/account/mfa", {
        method: "POST",
        body: { action: "enroll" },
      });
      setEnrollment(next);
    });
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

  function remove() {
    if (!factor) return;
    void run(async () => {
      await api("/api/account/mfa", {
        method: "POST",
        body: { action: "unenroll", factorId: factor.id },
      });
      await load();
    });
  }

  return (
    <Panel title="Two-step verification">
      {factor === undefined ? (
        <Notice>Loading…</Notice>
      ) : factor ? (
        <div className="flex items-center justify-between gap-4">
          <Notice>On. You'll enter a code from your authenticator app when you sign in.</Notice>
          <Button variant="quiet" onClick={remove}>
            Turn off
          </Button>
        </div>
      ) : enrollment ? (
        <form className="grid gap-4" onSubmit={verify} noValidate>
          {/* Only ever an <img>: an image element never runs script inside the SVG. */}
          {isSvgDataUri(enrollment.qr) ? (
            <img
              src={enrollment.qr}
              alt="QR code for your authenticator app"
              width={180}
              height={180}
              className="rounded bg-foreground p-2"
            />
          ) : null}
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
          <Button onClick={start}>Set up</Button>
        </div>
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {prompt}
    </Panel>
  );
}
