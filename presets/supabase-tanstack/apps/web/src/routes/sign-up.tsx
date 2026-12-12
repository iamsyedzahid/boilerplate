import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AccountForm } from "@/components/account-form";
import { Panel } from "@/components/ui";

export const Route = createFileRoute("/sign-up")({ component: SignUp });

function SignUp() {
  const navigate = useNavigate();
  return (
    <Panel title="Create an account">
      <AccountForm mode="sign-up" onDone={() => void navigate({ to: "/account" })} />
      <p className="text-sm">
        <Link to="/sign-in" className="text-primary underline">
          I already have an account
        </Link>
      </p>
    </Panel>
  );
}
