import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { newPasswordSchema } from "@app/shared/auth-rules";
import { authErrorMessage } from "@app/shared/errors";
import { RequireSession } from "@/components/require-session";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/reset-password")({ component: ResetPassword });

// The recovery link signs the person in (supabase-js reads it from the URL), so the new password is
// set on that session. Two-step accounts must still enter their code first.
function ResetPassword() {
  return <RequireSession>{() => <NewPasswordForm />}</RequireSession>;
}

function NewPasswordForm() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = newPasswordSchema.safeParse({ password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setBusy(true);
    const result = await supabase.auth.updateUser({ password: parsed.data.password });
    setBusy(false);
    if (result.error) setError(authErrorMessage(result.error));
    else void navigate({ to: "/account" });
  }

  return (
    <Panel title="Choose a new password">
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" disabled={busy}>
          Save password
        </Button>
      </form>
    </Panel>
  );
}
