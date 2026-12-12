import { useState } from "react";
import { View } from "react-native";
import { totpCodeSchema } from "@app/shared/auth-rules";
import { authErrorMessage, ERROR_MESSAGES } from "@app/shared/errors";
import { supabase } from "@/lib/supabase";
import { Button, Field, Message } from "./ui";

/** Raises the session to aal2; until then the database returns nothing for this account. */
export function MfaChallenge({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();

  async function submit() {
    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    const factors = await supabase.auth.mfa.listFactors();
    const factor = factors.data?.totp.find((f) => f.status === "verified");
    if (!factor) {
      setError(ERROR_MESSAGES.server_error);
      return;
    }
    const result = await supabase.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: parsed.data,
    });
    if (result.error) setError(authErrorMessage(result.error));
    else onDone();
  }

  return (
    <View style={{ gap: 12 }}>
      <Field
        label="Authenticator code"
        value={code}
        onChangeText={(text) => setCode(text.replace(/\D/g, ""))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        maxLength={6}
      />
      {error ? <Message tone="error">{error}</Message> : null}
      <Button label="Verify" onPress={() => void submit()} />
    </View>
  );
}
