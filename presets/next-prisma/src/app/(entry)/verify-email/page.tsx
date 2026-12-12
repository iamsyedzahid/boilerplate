import Link from "next/link";
import { userMessages } from "@/lib/messages";

export const metadata = { title: "Verify email" };

interface Props {
  // better-auth's verification link lands here, adding ?error=... when the token is bad.
  searchParams: Promise<{ error?: string }>;
}

export default async function VerifyEmailPage({ searchParams }: Props) {
  const { error } = await searchParams;
  return (
    <div className="card">
      <h1>Verify email</h1>
      {error ? (
        <>
          <p role="alert">{userMessages.invalidLink}</p>
          <p>Signing in sends a fresh verification link.</p>
          <Link href="/sign-in">Sign in</Link>
        </>
      ) : (
        <>
          <p role="status">Your email is verified. Sign in to continue.</p>
          <Link href="/sign-in">Sign in</Link>
        </>
      )}
    </div>
  );
}
