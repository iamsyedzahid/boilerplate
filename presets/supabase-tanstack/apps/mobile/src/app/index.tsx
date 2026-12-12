import { useEffect, useState } from "react";
import { ScrollView } from "react-native";
import { displayNameSchema } from "@app/shared/auth-rules";
import { ERROR_MESSAGES } from "@app/shared/errors";
import { MfaChallenge } from "@/components/mfa-challenge";
import { TwoStep } from "@/components/two-step";
import { Button, Field, LinkButton, Message, styles } from "@/components/ui";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

type Status = { tone: "info" | "error"; text: string };

type LoadResult = { kind: "needs-code" } | { kind: "ready"; name: string } | { kind: "error" };

// Two-step accounts get no rows until the code is entered, so the level is checked first.
async function loadProfile(userId: string): Promise<LoadResult> {
  const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level.error) {
    console.error(level.error);
    return { kind: "error" };
  }
  if (level.data.currentLevel === "aal1" && level.data.nextLevel === "aal2")
    return { kind: "needs-code" };
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .single();
  if (error) {
    console.error(error);
    return { kind: "error" };
  }
  return { kind: "ready", name: data.display_name ?? "" };
}

export default function Profile() {
  const session = useSession();
  const userId = session?.user.id;
  const [needsCode, setNeedsCode] = useState<boolean>();
  const [name, setName] = useState<string>();
  const [status, setStatus] = useState<Status>();

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    void loadProfile(userId).then((result) => {
      if (result.kind === "error") setStatus({ tone: "error", text: ERROR_MESSAGES.unavailable });
      setNeedsCode(result.kind === "needs-code");
      if (result.kind === "ready") setName(result.name);
    });
  }, [userId, attempt]);

  async function save() {
    if (!userId) return;
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) {
      setStatus({ tone: "error", text: parsed.error.issues[0]?.message ?? ERROR_MESSAGES.invalid });
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: parsed.data })
      .eq("id", userId);
    if (error) console.error(error);
    setStatus(
      error
        ? { tone: "error", text: ERROR_MESSAGES.server_error }
        : { tone: "info", text: "Saved." },
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      {needsCode ? (
        <MfaChallenge onDone={() => setAttempt((n) => n + 1)} />
      ) : name === undefined ? (
        status ? null : (
          <Message>Loading…</Message>
        )
      ) : (
        <>
          <Message>{session?.user.email}</Message>
          <Field label="Display name" value={name} onChangeText={setName} maxLength={60} />
          <Button label="Save" onPress={() => void save()} />
          <TwoStep />
        </>
      )}
      {status ? <Message tone={status.tone}>{status.text}</Message> : null}
      <LinkButton label="Sign out" onPress={() => void supabase.auth.signOut({ scope: "local" })} />
    </ScrollView>
  );
}
