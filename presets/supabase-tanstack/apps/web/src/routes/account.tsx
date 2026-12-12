import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { DELETE_CONFIRMATION, displayNameSchema } from "@app/shared/auth-rules";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { RequireSession } from "@/components/require-session";
import { useSensitiveAction } from "@/components/sensitive-action";
import { TwoStep } from "@/components/two-step";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/account")({ component: AccountPage });

function AccountPage() {
  return (
    <RequireSession>
      {(session) => (
        <>
          <h1 className="text-2xl font-semibold">Account</h1>
          <Profile userId={session.user.id} />
          <TwoStep />
          <Sessions session={session} />
          <DeleteAccount session={session} />
        </>
      )}
    </RequireSession>
  );
}

function Profile({ userId }: { userId: string }) {
  const [name, setName] = useState<string>();
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string }>();

  useEffect(() => {
    void supabase
      .from("profiles")
      .select("display_name")
      .eq("id", userId)
      .single()
      .then(({ data, error }) => {
        if (error) {
          console.error(error);
          setMessage({ tone: "error", text: ERROR_MESSAGES.unavailable });
        } else setName(data.display_name ?? "");
      });
  }, [userId]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) {
      setMessage({
        tone: "error",
        text: parsed.error.issues[0]?.message ?? ERROR_MESSAGES.invalid,
      });
      return;
    }
    // The browser client writes directly; RLS and the column grant decide what it may change.
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: parsed.data })
      .eq("id", userId);
    if (error) console.error(error);
    setMessage(
      error
        ? { tone: "error", text: ERROR_MESSAGES.server_error }
        : { tone: "info", text: "Saved." },
    );
  }

  return (
    <Panel title="Profile">
      {name === undefined && !message ? (
        <Notice>Loading…</Notice>
      ) : (
        <form className="grid gap-4" onSubmit={save} noValidate>
          <Field
            label="Display name"
            value={name ?? ""}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit">Save</Button>
        </form>
      )}
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
    </Panel>
  );
}

function Sessions({ session }: { session: Session }) {
  const navigate = useNavigate();
  const { run, prompt } = useSensitiveAction(session.user.email);
  const [done, setDone] = useState(false);

  return (
    <Panel title="Sessions">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="quiet"
          onClick={() =>
            void run(async () => {
              await api("/api/account/sessions", { method: "POST", body: { scope: "others" } });
              setDone(true);
            })
          }
        >
          Sign out other devices
        </Button>
        <Button
          variant="quiet"
          onClick={() =>
            void supabase.auth.signOut({ scope: "local" }).then(() => navigate({ to: "/" }))
          }
        >
          Sign out
        </Button>
      </div>
      {done ? <Notice>Other devices are signed out.</Notice> : null}
      {prompt}
    </Panel>
  );
}

function DeleteAccount({ session }: { session: Session }) {
  const navigate = useNavigate();
  const { run, prompt } = useSensitiveAction(session.user.email);
  const [confirm, setConfirm] = useState("");

  return (
    <Panel title="Delete account">
      <Notice>This permanently deletes your account and profile. It cannot be undone.</Notice>
      <Field
        label={`Type ${DELETE_CONFIRMATION} to confirm`}
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
      />
      <Button
        variant="danger"
        disabled={confirm !== DELETE_CONFIRMATION}
        onClick={() =>
          void run(async () => {
            await api("/api/account/delete", { method: "POST", body: { confirm } });
            await supabase.auth.signOut({ scope: "local" });
            await navigate({ to: "/" });
          })
        }
      >
        Delete my account
      </Button>
      {prompt}
    </Panel>
  );
}
