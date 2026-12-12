import { z } from "zod";
import { revokeSessionAction } from "@/app/account/actions";
import { AccountForm } from "@/components/account-form";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { getSession, requireUser } from "@/server/guards";

export const metadata = { title: "Confirm it is you" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const query = z.object({ next: z.string().max(512).optional() });

// Sensitive actions send people here when their sign-in is no longer recent.
// Signing in again (with the second factor when it is on) mints a fresh session.
export default async function ReauthPage({ searchParams }: Props) {
  const user = await requireUser();
  const session = await getSession();
  const parsed = query.safeParse(await searchParams);
  const next = safeRedirectPath(parsed.success ? parsed.data.next : undefined);
  const previousSessionId = session?.session.id;
  return (
    <AccountForm
      mode="reauth"
      email={user.email}
      next={next}
      endPreviousSession={previousSessionId ? revokeSessionAction.bind(null, previousSessionId) : undefined}
    />
  );
}
