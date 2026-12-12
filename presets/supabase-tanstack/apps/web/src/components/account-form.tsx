import { useState, type FormEvent } from "react";
import { accountFormSchema, emailOnlySchema } from "@app/shared/auth-rules";
import { authErrorMessage } from "@app/shared/errors";
import { supabase } from "@/lib/supabase";
import { Button, Field, Notice } from "./ui";

export type AccountFormMode = "sign-in" | "sign-up" | "reset";

const SUBMIT_LABEL: Record<AccountFormMode, string> = {
  "sign-in": "Sign in",
  "sign-up": "Create account",
  reset: "Send reset link",
};

/**
 * The one account form, used for the sign-in, sign-up and reset pages and for inline
 * re-authentication before sensitive actions, so validation and wording never drift apart.
 */
export function AccountForm({
  mode,
  lockedEmail,
  onDone,
}: {
  mode: AccountFormMode;
  /** Re-authentication: the signed-in email, which the person cannot change. */
  lockedEmail?: string | undefined;
  onDone: () => void;
}) {
  const [email, setEmail] = useState(lockedEmail ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = (mode === "reset" ? emailOnlySchema : accountFormSchema).safeParse({
      email,
      password,
    });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      setErrors({
        ...(flat["email"] && { email: flat["email"][0] }),
        ...(flat["password"] && { password: flat["password"][0] }),
      });
      return;
    }
    setErrors({});
    setBusy(true);
    const result =
      mode === "sign-in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : mode === "sign-up"
          ? await supabase.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: `${location.origin}/account` },
            })
          : await supabase.auth.resetPasswordForEmail(email, {
              redirectTo: `${location.origin}/reset-password`,
            });
    setBusy(false);
    if (result.error) {
      setErrors({ form: authErrorMessage(result.error) });
      return;
    }
    // Reset and confirm-email sign-ups say the same thing whether or not the address has an account.
    if (
      mode === "reset" ||
      (mode === "sign-up" && !("session" in result.data && result.data.session))
    ) {
      setSent(true);
      return;
    }
    onDone();
  }

  if (sent)
    return (
      <Notice>If that address can receive mail, a link is on its way. Check your inbox.</Notice>
    );

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <Field
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        readOnly={lockedEmail !== undefined}
        onChange={(event) => setEmail(event.target.value)}
        error={errors.email}
      />
      {mode === "reset" ? null : (
        <Field
          label="Password"
          type="password"
          autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
      )}
      {errors.form ? <Notice tone="error">{errors.form}</Notice> : null}
      <Button type="submit" disabled={busy}>
        {lockedEmail ? "Confirm it's you" : SUBMIT_LABEL[mode]}
      </Button>
    </form>
  );
}
