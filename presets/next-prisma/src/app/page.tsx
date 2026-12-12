import Link from "next/link";
import { clientEnv } from "@/env/client";
import { getSession } from "@/server/guards";

export default async function HomePage() {
  const session = await getSession();
  return (
    <section className="stack">
      <h1>{clientEnv.NEXT_PUBLIC_APP_NAME}</h1>
      {session ? (
        <p>
          Welcome back, {session.user.name}. Manage sign-in security from your <Link href="/account">account</Link>.
        </p>
      ) : (
        <p>
          <Link href="/sign-in">Sign in</Link> or <Link href="/sign-up">create an account</Link> to continue.
        </p>
      )}
    </section>
  );
}
