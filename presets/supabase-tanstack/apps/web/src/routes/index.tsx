import { createFileRoute, Link } from "@tanstack/react-router";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const session = useSession();
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Welcome</h1>
      {session ? (
        <p className="text-muted">
          Signed in as {session.user.email}.{" "}
          <Link to="/account" className="text-primary underline">
            Manage your account
          </Link>
        </p>
      ) : session === null ? (
        <p className="flex gap-4">
          <Link to="/sign-in" className="text-primary underline">
            Sign in
          </Link>
          <Link to="/sign-up" className="text-primary underline">
            Create an account
          </Link>
        </p>
      ) : null}
    </div>
  );
}
