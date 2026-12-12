import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import { clientEnv } from "@/env/client";
import { getSession } from "@/server/guards";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: clientEnv.NEXT_PUBLIC_APP_NAME, template: `%s | ${clientEnv.NEXT_PUBLIC_APP_NAME}` },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  const user = session && !session.user.suspended ? session.user : null;
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            {clientEnv.NEXT_PUBLIC_APP_NAME}
          </Link>
          <nav aria-label="Main">
            {user ? (
              <>
                {/* Convenience link only; /admin is guarded on the server. */}
                {user.role === "admin" ? <Link href="/admin/users">Admin</Link> : null}
                <Link href="/account">Account</Link>
                <SignOutButton />
              </>
            ) : (
              <>
                <Link href="/sign-in">Sign in</Link>
                <Link href="/sign-up">Create account</Link>
              </>
            )}
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
