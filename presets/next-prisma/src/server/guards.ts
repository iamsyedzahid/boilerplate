import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { checkAccess, type AccessUser } from "@/lib/authz";
import { getAuth } from "./auth";

// cache() dedupes the session lookup across a layout, page and actions in one request.
// headers() runs first so prerendering bails out to dynamic rendering before
// the auth instance (and its runtime secrets) is touched.
export const getSession = cache(async () => {
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
});

export interface SignedInUser extends AccessUser {
  email: string;
  name: string;
  twoFactorEnabled: boolean;
}

function toSignedInUser(user: NonNullable<Awaited<ReturnType<typeof getSession>>>["user"]): SignedInUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    suspended: user.suspended,
    twoFactorEnabled: user.twoFactorEnabled ?? false,
  };
}

// Every protected page and server action calls one of these; hiding a link in
// the UI is never the access check.
export async function requireUser(): Promise<SignedInUser> {
  const session = await getSession();
  const user = session ? toSignedInUser(session.user) : null;
  const access = checkAccess(user, "user");
  if (!access.ok || !user) redirect("/sign-in");
  return user;
}

export async function requireAdmin(): Promise<SignedInUser> {
  const session = await getSession();
  const user = session ? toSignedInUser(session.user) : null;
  const access = checkAccess(user, "admin");
  if (!access.ok || !user) {
    if (access.ok === false && access.reason === "forbidden") notFound();
    redirect("/sign-in");
  }
  return user;
}
