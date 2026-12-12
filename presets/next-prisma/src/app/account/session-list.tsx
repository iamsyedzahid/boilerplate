"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/form-error";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/messages";
import { revokeSessionAction } from "./actions";

export interface SessionRow {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  current: boolean;
}

export function SessionList({ sessions }: { sessions: SessionRow[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function revokeOne(id: string) {
    setError(null);
    setPending(true);
    const { error } = await revokeSessionAction(id);
    setPending(false);
    if (error) setError(error);
  }

  async function revokeOthers() {
    setError(null);
    setPending(true);
    const { error } = await authClient.revokeOtherSessions();
    setPending(false);
    if (error) return setError(authErrorMessage(error));
    router.refresh();
  }

  const others = sessions.filter((session) => !session.current);

  return (
    <>
      <ul className="sessions">
        {sessions.map((session) => (
          <li key={session.id}>
            <span>
              {session.userAgent ?? "Unknown device"}
              {session.ipAddress ? ` (${session.ipAddress})` : ""}, signed in {session.createdAt.slice(0, 10)}
              {session.current ? " - this device" : ""}
            </span>
            {session.current ? null : (
              <button type="button" disabled={pending} onClick={() => revokeOne(session.id)}>
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 ? (
        <button type="button" disabled={pending} onClick={revokeOthers}>
          Sign out all other devices
        </button>
      ) : null}
      <FormError message={error} returnTo="/account" />
    </>
  );
}
