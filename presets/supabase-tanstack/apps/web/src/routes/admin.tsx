import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ROLES, type Role } from "@app/shared/auth-rules";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { searchSchema } from "@app/shared/search";
import { RequireSession } from "@/components/require-session";
import { useSensitiveAction } from "@/components/sensitive-action";
import { Button, Field, Notice, Panel } from "@/components/ui";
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
function usePagedList<T>(path: string, search?: string) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "idle" | "end">("loading");
  const [error, setError] = useState<string>();
  const key = `${path}?${search ?? ""}`;
  const [listKey, setListKey] = useState(key);

  // A new search shows as loading in the same render, instead of an effect setting it a render later.
  if (listKey !== key) {
    setListKey(key);
    setState("loading");
  }

  const load = useCallback(
    (after: string | null, isCurrent: () => boolean = () => true) => {
      const query = new URLSearchParams({
        ...(search ? { q: search } : {}),
        ...(after ? { cursor: after } : {}),
      });
      return api<Page<T>>(query.size ? `${path}?${query}` : path).then(
        (page) => {
          if (!isCurrent()) return;
          setItems((current) => (after ? [...current, ...page.items] : page.items));
          setCursor(page.nextCursor);
          setState(page.nextCursor ? "idle" : "end");
        },
        (caught: unknown) => {
          if (!isCurrent()) return;
          setError(messageFor(caught));
          setState("end");
        },
      );
    },
    [path, search],
  );

  useEffect(() => {
    let current = true;
    void load(null, () => current);
    // A newer search replaces this one, so a late answer must not overwrite its list.
    return () => {
      current = false;
    };
  }, [load]);

  function loadAfter(after: string | null) {
    setState("loading");
    void load(after);
  }

  return { items, error, state, more: () => loadAfter(cursor), reload: () => loadAfter(null) };
}

function AdminPage() {
  return (
    <RequireSession>
      {(session) => (
        <>
          <h1 className="text-2xl font-semibold">Admin</h1>
          <Users email={session.user.email} />
          <AuditLog />
        </>
      )}
    </RequireSession>
  );
}

function Users({ email }: { email: string | undefined }) {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState<string>();
  const [searchError, setSearchError] = useState<string>();
  const { items, error, state, more, reload } = usePagedList<UserRow>("/api/admin/users", search);
  // Role and suspension changes need a recent sign-in, asked for inline.
  const { run, prompt } = useSensitiveAction(email);

  function act(path: string, body: unknown) {
    void run(async () => {
      await api(path, { method: "POST", body });
      reload();
    });
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) {
      setSearchError(undefined);
      setSearch(undefined);
      return;
    }
    const parsed = searchSchema.safeParse(draft);
    setSearchError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) setSearch(parsed.data);
  }

  return (
    <Panel title="Users">
      <form className="flex items-end gap-2" onSubmit={submitSearch} role="search" noValidate>
        <div className="grow">
          <Field
            label="Search by email"
            type="search"
            maxLength={100}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            error={searchError}
          />
        </div>
        <Button type="submit" variant="quiet">
          Search
        </Button>
      </form>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {prompt}
      {state === "end" && items.length === 0 && !error ? (
        <Notice>{search ? "No matching users." : "No users yet."}</Notice>
      ) : null}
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
                  act("/api/admin/role", { userId: user.id, role: event.target.value })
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
                  act("/api/admin/suspend", { userId: user.id, suspended: !user.suspended_at })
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
