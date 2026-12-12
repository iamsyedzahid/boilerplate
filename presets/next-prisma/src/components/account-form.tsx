"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { clientEnv } from "@/env/client";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage, userMessages } from "@/lib/messages";

export type AccountFormMode = "sign-in" | "reauth" | "sign-up" | "forgot-password" | "reset-password";

type Step = "credentials" | "totp" | "backup-code";

const titles: Record<AccountFormMode, string> = {
  "sign-in": `Sign in to ${clientEnv.NEXT_PUBLIC_APP_NAME}`,
  reauth: "Confirm it is you",
  "sign-up": `Create your ${clientEnv.NEXT_PUBLIC_APP_NAME} account`,
  "forgot-password": "Reset your password",
  "reset-password": "Choose a new password",
};

const submitLabels: Record<AccountFormMode, string> = {
  "sign-in": "Sign in",
  reauth: "Continue",
  "sign-up": "Create account",
  "forgot-password": "Send reset link",
  "reset-password": "Save new password",
};

interface AccountFormProps {
  mode: AccountFormMode;
  token?: string;
  // Same-origin path to open after signing in; the page validates it with safeRedirectPath.
  next?: string;
  // reauth only: the signed-in email, fixed so re-authentication cannot switch accounts.
  email?: string;
  // reauth only: ends the session being replaced, so the device list shows one row per device.
  endPreviousSession?: () => Promise<{ error: string | null }>;
}

// One form for every entry screen keeps validation, error wording and the
// two-step sign-in identical wherever a person signs in, including the
// re-authentication that sensitive actions ask for.
export function AccountForm({ mode, token, next = "/account", email: fixedEmail, endPreviousSession }: AccountFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("credentials");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function finishSignIn() {
    if (endPreviousSession) {
      const { error } = await endPreviousSession();
      if (error) return setError(error);
    }
    router.push(next);
    router.refresh();
  }

  async function submitCredentials(form: FormData) {
    const email = fixedEmail ?? String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    switch (mode) {
      case "sign-in":
      case "reauth": {
        const { data, error } = await authClient.signIn.email({ email, password });
        if (error) return setError(authErrorMessage(error));
        if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return setStep("totp");
        return finishSignIn();
      }
      case "sign-up": {
        const name = String(form.get("name") ?? "");
        const { error } = await authClient.signUp.email({ name, email, password, callbackURL: "/verify-email" });
        if (error) return setError(authErrorMessage(error));
        return setNotice("Check your inbox for a link to verify your email, then sign in.");
      }
      case "forgot-password": {
        const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
        // Same reply whether or not the account exists, so the form cannot be used to probe emails.
        if (error?.status === 429) return setError(userMessages.rateLimited);
        return setNotice("If an account uses that email, a reset link is on its way.");
      }
      case "reset-password": {
        if (!token) return setError(userMessages.invalidLink);
        const { error } = await authClient.resetPassword({ newPassword: password, token });
        if (error) return setError(authErrorMessage(error));
        return setNotice("Your password has been changed and other sessions were signed out.");
      }
    }
  }

  async function submitSecondFactor(form: FormData) {
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    const { error } =
      step === "totp" ? await authClient.twoFactor.verifyTotp({ code }) : await authClient.twoFactor.verifyBackupCode({ code });
    if (error) return setError(authErrorMessage(error));
    return finishSignIn();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const form = new FormData(event.currentTarget);
      await (step === "credentials" ? submitCredentials(form) : submitSecondFactor(form));
    } catch {
      // Network failures never reach the server log; the browser console keeps the cause.
      setError(userMessages.generic);
    } finally {
      setPending(false);
    }
  }

  if (notice) {
    return (
      <div className="card">
        <h1>{titles[mode]}</h1>
        <p role="status">{notice}</p>
        <Link href="/sign-in">Back to sign in</Link>
      </div>
    );
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <h1>{step === "credentials" ? titles[mode] : "Two-step verification"}</h1>

      {step === "credentials" ? (
        <>
          {mode === "sign-up" ? (
            <label>
              Name
              <input name="name" autoComplete="name" required maxLength={100} />
            </label>
          ) : null}
          {mode === "reauth" ? <p>Enter your password to continue as {fixedEmail}.</p> : null}
          {mode !== "reset-password" && mode !== "reauth" ? (
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
          ) : null}
          {mode !== "forgot-password" ? (
            <label>
              {mode === "reset-password" ? "New password" : "Password"}
              <input
                name="password"
                type="password"
                autoComplete={mode === "sign-in" || mode === "reauth" ? "current-password" : "new-password"}
                required
                minLength={mode === "sign-in" || mode === "reauth" ? undefined : 12}
                maxLength={128}
              />
            </label>
          ) : null}
        </>
      ) : (
        <label>
          {step === "totp" ? "Code from your authenticator app" : "Backup code"}
          <input
            name="code"
            autoComplete="one-time-code"
            inputMode={step === "totp" ? "numeric" : "text"}
            required
            autoFocus
            maxLength={32}
          />
        </label>
      )}

      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={pending}>
        {pending ? "Please wait" : step === "credentials" ? submitLabels[mode] : "Verify"}
      </button>

      {step !== "credentials" ? (
        <button type="button" className="link" onClick={() => setStep(step === "totp" ? "backup-code" : "totp")}>
          {step === "totp" ? "Use a backup code instead" : "Use your authenticator app instead"}
        </button>
      ) : null}

      {step === "credentials" ? (
        <p className="links">
          {mode === "reauth" ? null : mode === "sign-in" ? (
            <>
              <Link href="/forgot-password">Forgot password?</Link> <Link href="/sign-up">Create an account</Link>
            </>
          ) : (
            <Link href="/sign-in">Already have an account? Sign in</Link>
          )}
        </p>
      ) : null}
    </form>
  );
}
