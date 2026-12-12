import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { newPasswordSchema } from "@app/shared/auth-rules";
import { RequireSession } from "@/components/require-session";
import { useSensitiveAction } from "@/components/sensitive-action";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api";

export const Route = createFileRoute("/reset-password")({ component: ResetPassword });

// The recovery link signs the person in (supabase-js reads it from the URL), so the new password is
// set on that session through the same recent-sign-in check as any password change; the recovery
// sign-in counts as recent. Two-step accounts must still enter their code first.
function ResetPassword() {
  return (
    <RequireSession>{(session) => <NewPasswordForm email={session.user.email} />}</RequireSession>
  );
}

function NewPasswordForm({ email }: { email: string | undefined }) {
  const navigate = useNavigate();
  const { run, prompt } = useSensitiveAction(email);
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
    setError(undefined);
    setBusy(true);
    await run(async () => {
      await api("/api/account/password", { method: "POST", body: parsed.data });
      await navigate({ to: "/account" });
    });
    setBusy(false);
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
      {prompt}
    </Panel>
  );
}
