import Link from "next/link";
import { AccountForm } from "@/components/account-form";
import { userMessages } from "@/lib/messages";

export const metadata = { title: "Choose a new password" };

interface Props {
  // better-auth redirects here with ?token=... or, for a bad link, ?error=INVALID_TOKEN.
  searchParams: Promise<{ token?: string; error?: string }>;
}

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token, error } = await searchParams;
  if (error || !token) {
    return (
      <div className="card">
        <h1>Choose a new password</h1>
        <p role="alert">{userMessages.invalidLink}</p>
        <Link href="/forgot-password">Request a new link</Link>
      </div>
    );
  }
  return <AccountForm mode="reset-password" token={token} />;
}
