import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { accountFormSchema, DELETE_CONFIRMATION, displayNameSchema } from "@app/shared/auth-rules";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { AVATAR_INPUT_TYPES, AVATAR_MAX_BYTES } from "@app/shared/upload";
import { RequireSession } from "@/components/require-session";
import { useSensitiveAction } from "@/components/sensitive-action";
import { TwoStep } from "@/components/two-step";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/account")({ component: AccountPage });

function AccountPage() {
  return (
    <RequireSession>
      {(session) => (
        <>
          <h1 className="text-2xl font-semibold">Account</h1>
          <Profile userId={session.user.id} />
          <Photo />
          <SignInDetails session={session} />
          <TwoStep email={session.user.email} />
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

function Photo() {
  const [url, setUrl] = useState<string | null>();
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string }>();
  const [busy, setBusy] = useState(false);

  // State is set only once the answer arrives, so the mount effect does not render twice in a row.
  const load = useCallback(
    () =>
      api<{ url: string | null }>("/api/account/avatar").then(
        (avatar) => setUrl(avatar.url),
        (caught: unknown) => {
          if (!(caught instanceof ApiError)) console.error(caught);
          setUrl(null);
          setMessage({ tone: "error", text: ERROR_MESSAGES.unavailable });
        },
      ),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function upload(file: File) {
    setMessage(undefined);
    // Early feedback only; the server checks the bytes themselves and re-encodes the image.
    if (file.size > AVATAR_MAX_BYTES) {
      setMessage({ tone: "error", text: "Choose a photo under 5 MB." });
      return;
    }
    const body = new FormData();
    body.append("file", file);
    setBusy(true);
    try {
      await api("/api/account/avatar", { method: "POST", body });
      await load();
      setMessage({ tone: "info", text: "Saved." });
    } catch (caught) {
      if (!(caught instanceof ApiError)) console.error(caught);
      setMessage({
        tone: "error",
        text:
          caught instanceof ApiError && caught.code === "invalid"
            ? "Use a PNG, JPEG or WebP photo."
            : ERROR_MESSAGES.server_error,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Photo">
      {url === undefined ? (
        <Notice>Loading…</Notice>
      ) : url ? (
        <img src={url} alt="Your profile photo" width={96} height={96} className="rounded-full" />
      ) : (
        <Notice>No photo yet.</Notice>
      )}
      <label className="grid gap-1 text-sm">
        <span>Choose a photo (PNG, JPEG or WebP, up to 5 MB)</span>
        <input
          type="file"
          accept={AVATAR_INPUT_TYPES.join(",")}
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </label>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
    </Panel>
  );
}

function SignInDetails({ session }: { session: Session }) {
  const { run, prompt } = useSensitiveAction(session.user.email);
  const [email, setEmail] = useState(session.user.email ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{
    email?: string | undefined;
    password?: string | undefined;
  }>({});
  const [done, setDone] = useState<string>();

  function changeEmail(event: FormEvent) {
    event.preventDefault();
    const parsed = accountFormSchema.shape.email.safeParse(email);
    if (!parsed.success) {
      setErrors({ email: parsed.error.issues[0]?.message });
      return;
    }
    setErrors({});
    void run(async () => {
      await api("/api/account/email", { method: "POST", body: { email: parsed.data } });
      setDone("Check both inboxes to confirm the new address.");
    });
  }

  function changePassword(event: FormEvent) {
    event.preventDefault();
    const parsed = accountFormSchema.shape.password.safeParse(password);
    if (!parsed.success) {
      setErrors({ password: parsed.error.issues[0]?.message });
      return;
    }
    setErrors({});
    void run(async () => {
      await api("/api/account/password", { method: "POST", body: { password: parsed.data } });
      setPassword("");
      setDone("Password changed.");
    });
  }

  return (
    <Panel title="Sign-in details">
      <form className="grid gap-4" onSubmit={changeEmail} noValidate>
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <Button type="submit" variant="quiet">
          Change email
        </Button>
      </form>
      <form className="grid gap-4" onSubmit={changePassword} noValidate>
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          maxLength={72}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <Button type="submit" variant="quiet">
          Change password
        </Button>
      </form>
      {done ? <Notice>{done}</Notice> : null}
      {prompt}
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
