import { useState } from "react";
import { ScrollView, View } from "react-native";
import { AccountForm, type AccountFormMode } from "@/components/account-form";
import { LinkButton, styles } from "@/components/ui";

// The root layout swaps to the profile screen as soon as a session exists, so onDone has nothing to do.
const noop = () => undefined;

export default function SignIn() {
  const [mode, setMode] = useState<AccountFormMode>("sign-in");
  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <AccountForm key={mode} mode={mode} onDone={noop} />
      <View style={{ flexDirection: "row", gap: 16 }}>
        {mode !== "sign-in" ? (
          <LinkButton label="Sign in" onPress={() => setMode("sign-in")} />
        ) : null}
        {mode !== "sign-up" ? (
          <LinkButton label="Create an account" onPress={() => setMode("sign-up")} />
        ) : null}
        {mode !== "reset" ? (
          <LinkButton label="Forgot password" onPress={() => setMode("reset")} />
        ) : null}
      </View>
    </ScrollView>
  );
}
