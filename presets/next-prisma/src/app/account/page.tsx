import { headers } from "next/headers";
import { getAuth } from "@/server/auth";
import { getSession, requireUser } from "@/server/guards";
import { SessionList, type SessionRow } from "./session-list";
import { TwoFactorSettings } from "./two-factor-settings";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();
  const requestHeaders = await headers();
  const [current, sessions] = await Promise.all([getSession(), getAuth().api.listSessions({ headers: requestHeaders })]);
  const rows: SessionRow[] = sessions.map((session) => ({
    id: session.id,
    userAgent: session.userAgent ?? null,
    ipAddress: session.ipAddress ?? null,
    createdAt: session.createdAt.toISOString(),
    current: session.id === current?.session.id,
  }));

  return (
    <section className="stack">
      <h1>Account</h1>
      <p>
        Signed in as {user.name} ({user.email})
      </p>
      <h2>Two-step verification</h2>
      <TwoFactorSettings enabled={user.twoFactorEnabled} />
      <h2>Signed-in devices</h2>
      <SessionList sessions={rows} />
    </section>
  );
}
