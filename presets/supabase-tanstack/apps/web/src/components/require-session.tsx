import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { needsMfaCode, useSession } from "@/lib/session";
import { MfaChallenge } from "./mfa-challenge";
import { Notice, Panel } from "./ui";

/**
 * Shows children only to a signed-in person whose session is at the level their account needs.
 * This is for the screen only: the database and the /api guards enforce the same rules.
 */
export function RequireSession({ children }: { children: (session: Session) => ReactNode }) {
  const session = useSession();
  const here = useLocation({ select: (location) => location.href });
  const [needsCode, setNeedsCode] = useState<boolean>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!session) return;
    needsMfaCode().then(setNeedsCode, (error: unknown) => {
      console.error(error);
      setFailed(true);
    });
  }, [session]);

  if (session === undefined) return <Notice>Loading…</Notice>;
  if (session === null)
    return (
      <Notice>
        <Link to="/sign-in" search={{ next: here }} className="text-primary underline">
          Sign in
        </Link>{" "}
        to continue.
      </Notice>
    );
  if (failed) return <Notice tone="error">{ERROR_MESSAGES.unavailable}</Notice>;
  if (needsCode === undefined) return <Notice>Loading…</Notice>;
  if (needsCode)
    return (
      <Panel title="Two-step verification">
        <MfaChallenge onDone={() => setNeedsCode(false)} />
      </Panel>
    );
  return <>{children(session)}</>;
}
