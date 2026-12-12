import { useState } from "react";
import { View } from "react-native";
import { accountFormSchema, emailOnlySchema } from "@app/shared/auth-rules";
import { authErrorMessage } from "@app/shared/errors";
import { supabase } from "@/lib/supabase";
import { Button, Field, Message } from "./ui";

export type AccountFormMode = "sign-in" | "sign-up" | "reset";

const SUBMIT_LABEL: Record<AccountFormMode, string> = {
  "sign-in": "Sign in",
  "sign-up": "Create account",
  reset: "Send reset link",
};

/** The one account form for sign-in, sign-up and reset, validated by the same shared rules as web. */
export function AccountForm({ mode, onDone }: { mode: AccountFormMode; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const parsed = (mode === "reset" ? emailOnlySchema : accountFormSchema).safeParse({
      email,
      password,
    });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      setErrors({ email: flat["email"]?.[0], password: flat["password"]?.[0] });
      return;
    }
    setErrors({});
    setBusy(true);
    const result =
      mode === "sign-in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : mode === "sign-up"
          ? await supabase.auth.signUp({ email, password })
          : await supabase.auth.resetPasswordForEmail(email);
    setBusy(false);
    if (result.error) {
      setErrors({ form: authErrorMessage(result.error) });
      return;
    }
    // Same words whether or not the address has an account.
    if (
      mode === "reset" ||
      (mode === "sign-up" && !("session" in result.data && result.data.session))
    ) {
      setSent(true);
      return;
    }
    onDone();
  }

  if (sent) return <Message>If that address can receive mail, a link is on its way.</Message>;

  return (
    <View style={{ gap: 12 }}>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={errors.email}
      />
      {mode === "reset" ? null : (
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
          error={errors.password}
        />
      )}
      {errors.form ? <Message tone="error">{errors.form}</Message> : null}
      <Button label={SUBMIT_LABEL[mode]} onPress={() => void submit()} disabled={busy} />
    </View>
  );
}
