import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { safeRedirectPath } from "@app/shared/redirect";
import { AccountForm } from "@/components/account-form";
import { MfaChallenge } from "@/components/mfa-challenge";
import { Panel } from "@/components/ui";
import { needsMfaCode } from "@/lib/session";

export const Route = createFileRoute("/sign-in")({
  // Where to go after signing in; only a path on this site survives safeRedirectPath.
  validateSearch: z.object({ next: z.string().max(2048).optional().catch(undefined) }),
  component: SignIn,
});

function SignIn() {
  const navigate = useNavigate();
  const [step, setStep] = useState<"password" | "code">("password");
  const { next } = Route.useSearch();
  const finish = () => void navigate({ href: safeRedirectPath(next ?? "/account") });

  return (
    <Panel title={step === "password" ? "Sign in" : "Two-step verification"}>
      {step === "password" ? (
        <>
          <AccountForm
            mode="sign-in"
            onDone={() => {
              needsMfaCode().then(
                (needed) => (needed ? setStep("code") : finish()),
                (error: unknown) => {
                  // The account page repeats the check, so a failed lookup here only costs a redirect.
                  console.error(error);
                  finish();
                },
              );
            }}
          />
          <p className="flex gap-4 text-sm">
            <Link to="/forgot-password" className="text-primary underline">
              Forgot password
            </Link>
            <Link to="/sign-up" className="text-primary underline">
              Create an account
            </Link>
          </p>
        </>
      ) : (
        <MfaChallenge onDone={finish} />
      )}
    </Panel>
  );
}
