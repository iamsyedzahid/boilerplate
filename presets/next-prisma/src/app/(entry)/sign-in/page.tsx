import { z } from "zod";
import { AccountForm } from "@/components/account-form";
import { safeRedirectPath } from "@/lib/safe-redirect";

export const metadata = { title: "Sign in" };

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const query = z.object({ next: z.string().max(512).optional() });

export default async function SignInPage({ searchParams }: Props) {
  const parsed = query.safeParse(await searchParams);
  return <AccountForm mode="sign-in" next={safeRedirectPath(parsed.success ? parsed.data.next : undefined)} />;
}
