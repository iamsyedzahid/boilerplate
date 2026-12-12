"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FormError } from "@/components/form-error";
import { QrCode } from "@/components/qr-code";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage, userMessages } from "@/lib/messages";

interface Enrollment {
  secret: string;
  totpURI: string;
  backupCodes: string[];
}

// Enabling is two steps: better-auth stores the secret unverified, and two-step
// sign-in only turns on once a code from the app proves the secret was saved.
export function TwoFactorSettings({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handle(event: FormEvent<HTMLFormElement>, run: (form: FormData) => Promise<void>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await run(new FormData(event.currentTarget));
    } catch {
      setError(userMessages.generic);
    } finally {
      setPending(false);
    }
  }

  async function start(form: FormData) {
    const { data, error } = await authClient.twoFactor.enable({ method: "totp", password: String(form.get("password") ?? "") });
    if (error || data?.method !== "totp") return setError(authErrorMessage(error));
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
    setEnrollment({ secret, totpURI: data.totpURI, backupCodes: data.backupCodes });
  }

  async function confirm(form: FormData) {
    const { error } = await authClient.twoFactor.verifyTotp({ code: String(form.get("code") ?? "").replace(/\s/g, "") });
    if (error) return setError(authErrorMessage(error));
    setEnrollment(null);
    router.refresh();
  }

  async function disable(form: FormData) {
    const { error } = await authClient.twoFactor.disable({ password: String(form.get("password") ?? "") });
    if (error) return setError(authErrorMessage(error));
    router.refresh();
  }

  const errorLine = <FormError message={error} returnTo="/account" />;

  if (enabled) {
    return (
      <form onSubmit={(event) => handle(event, disable)}>
        <p>Two-step verification is on.</p>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {errorLine}
        <button type="submit" className="danger" disabled={pending}>
          Turn off two-step verification
        </button>
      </form>
    );
  }

  if (enrollment) {
    return (
      <form onSubmit={(event) => handle(event, confirm)}>
        <p>
          Scan this code with your authenticator app, or enter the key by hand, then enter the 6-digit code it shows.
        </p>
        <QrCode value={enrollment.totpURI} label="QR code for setting up your authenticator app" />
        <p>
          Key: <code>{enrollment.secret}</code> · <a href={enrollment.totpURI}>Open setup link</a>
        </p>
        <p>Save these backup codes somewhere safe. Each one signs you in once if you lose your device.</p>
        <ul className="codes">
          {enrollment.backupCodes.map((code) => (
            <li key={code}>
              <code>{code}</code>
            </li>
          ))}
        </ul>
        <label>
          Code from your authenticator app
          <input name="code" autoComplete="one-time-code" inputMode="numeric" required />
        </label>
        {errorLine}
        <button type="submit" disabled={pending}>
          Turn on two-step verification
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={(event) => handle(event, start)}>
      <p>Two-step verification is off. Confirm your password to set it up.</p>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {errorLine}
      <button type="submit" disabled={pending}>
        Set up two-step verification
      </button>
    </form>
  );
}
