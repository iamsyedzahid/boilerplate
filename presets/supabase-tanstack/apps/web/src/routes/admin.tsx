import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ROLES, type Role } from "@app/shared/auth-rules";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { RequireSession } from "@/components/require-session";
import { Button, Notice, Panel } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

export const Route = createFileRoute("/admin")({ component: AdminPage });

type UserRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  suspended_at: string | null;
  created_at: string;
  role: Role;
};
type AuditRow = {
  id: string;
  actor_id: string | null;
  target_id: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
};
type Page<T> = { items: T[]; nextCursor: string | null };

function messageFor(error: unknown) {
  if (!(error instanceof ApiError)) console.error(error);
  return error instanceof ApiError ? error.message : ERROR_MESSAGES.server_error;
}

/** Keyset-paginated list: each page asks for rows after the last cursor, never an offset. */
function usePagedList<T>(path: string) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "end">("loading");
  const [error, setError] = useState<string>();

  const load = useCallback(
    async (after: string | null) => {
      setState("loading");
      try {
        const page = await api<Page<T>>(
          after ? `${path}?cursor=${encodeURIComponent(after)}` : path,
        );
        setItems((current) => (after ? [...current, ...page.items] : page.items));
        setCursor(page.nextCursor);
        setState(page.nextCursor ? "idle" : "end");
      } catch (caught) {
        setError(messageFor(caught));
        setState("end");
      }
    },
    [path],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  return { items, error, state, more: () => void load(cursor), reload: () => void load(null) };
}

function AdminPage() {
  return (
    <RequireSession>
      {() => (
        <>
          <h1 className="text-2xl font-semibold">Admin</h1>
          <Users />
          <AuditLog />
        </>
      )}
    </RequireSession>
  );
}

function Users() {
  const { items, error, state, more, reload } = usePagedList<UserRow>("/api/admin/users");
  const [actionError, setActionError] = useState<string>();

  async function act(path: string, body: unknown) {
    setActionError(undefined);
    try {
      await api(path, { method: "POST", body });
      reload();
    } catch (caught) {
      setActionError(messageFor(caught));
    }
  }

  return (
    <Panel title="Users">
      {error ? <Notice tone="error">{error}</Notice> : null}
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}
      {state === "end" && items.length === 0 && !error ? <Notice>No users yet.</Notice> : null}
      <ul className="grid gap-2">
        {items.map((user) => (
          <li
            key={user.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface p-3 text-sm"
          >
            <span>
              {user.display_name ?? user.email ?? user.id}
              {user.suspended_at ? <span className="ml-2 text-danger">Suspended</span> : null}
            </span>
            <span className="flex gap-2">
              <label className="sr-only" htmlFor={`role-${user.id}`}>
                Role
              </label>
              <select
                id={`role-${user.id}`}
                value={user.role}
                onChange={(event) =>
                  void act("/api/admin/role", { userId: user.id, role: event.target.value })
                }
                className="rounded-md border border-border bg-background px-2"
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
              <Button
                variant="quiet"
                onClick={() =>
                  void act("/api/admin/suspend", { userId: user.id, suspended: !user.suspended_at })
                }
              >
                {user.suspended_at ? "Unsuspend" : "Suspend"}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {state === "loading" ? <Notice>Loading…</Notice> : null}
      {state === "idle" ? (
        <Button variant="quiet" onClick={more}>
          Load more
        </Button>
      ) : null}
    </Panel>
  );
}

function AuditLog() {
  const { items, error, state, more } = usePagedList<AuditRow>("/api/admin/audit");
  return (
    <Panel title="Audit log">
      {error ? <Notice tone="error">{error}</Notice> : null}
      {state === "end" && items.length === 0 && !error ? (
        <Notice>No staff actions yet.</Notice>
      ) : null}
      <ul className="grid gap-2 text-sm">
        {items.map((row) => (
          <li key={row.id} className="rounded-md bg-surface p-3">
            <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString()}</time> ·{" "}
            {row.action} · by {row.actor_id ?? "deleted account"} on{" "}
            {row.target_id ?? "deleted account"}
            {Object.keys(row.details).length ? (
              <code className="ml-2 text-muted">{JSON.stringify(row.details)}</code>
            ) : null}
          </li>
        ))}
      </ul>
      {state === "loading" ? <Notice>Loading…</Notice> : null}
      {state === "idle" ? (
        <Button variant="quiet" onClick={more}>
          Load more
        </Button>
      ) : null}
    </Panel>
  );
}
