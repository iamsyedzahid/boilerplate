import { createFileRoute } from "@tanstack/react-router";
import { AccountForm } from "@/components/account-form";
import { Panel } from "@/components/ui";

export const Route = createFileRoute("/forgot-password")({ component: ForgotPassword });

function ForgotPassword() {
  return (
    <Panel title="Reset your password">
      <AccountForm mode="reset" onDone={() => undefined} />
    </Panel>
  );
}
