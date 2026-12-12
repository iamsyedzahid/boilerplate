"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { userMessages } from "@/lib/messages";

export function SignOutButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) return setError(userMessages.generic);
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <>
      <button type="button" className="link" onClick={signOut}>
        Sign out
      </button>
      {error ? (
        <span role="alert" className="error">
          {error}
        </span>
      ) : null}
    </>
  );
}
