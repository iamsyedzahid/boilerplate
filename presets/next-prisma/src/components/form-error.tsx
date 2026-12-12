import Link from "next/link";
import { userMessages } from "@/lib/messages";
import { reauthPath } from "@/lib/reauth";

// One error line for every form; when the server asks for a recent sign-in it
// links to the re-authentication screen and comes back to `returnTo`.
export function FormError({ message, returnTo }: { message: string | null; returnTo: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="error">
      {message}
      {message === userMessages.reauthRequired ? (
        <>
          {" "}
          <Link href={reauthPath(returnTo)}>Sign in again</Link>
        </>
      ) : null}
    </p>
  );
}
