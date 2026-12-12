import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Image } from "expo-image";
import type { Factor } from "@supabase/supabase-js";
import { totpCodeSchema } from "@app/shared/auth-rules";
import { authErrorMessage, ERROR_MESSAGES } from "@app/shared/errors";
import { isSvgDataUri, svgDataUri, svgMarkupFromClient } from "@app/shared/qr";
import { supabase } from "@/lib/supabase";
import { colors } from "@/lib/theme";
import { Button, Field, LinkButton, Message, styles } from "./ui";

type Enrollment = { factorId: string; qr: string; secret: string };

/**
 * TOTP enrol and remove. The QR code is only ever an image source (expo-image decodes SVG without
 * running script); the key is shown as text for manual entry. Auth requires aal2 to remove a
 * verified factor.
 */
/** The verified authenticator, null when there is none, or "error" when the lookup failed. */
async function verifiedFactor(): Promise<Factor | null | "error"> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    console.error(error);
    return "error";
  }
  return data.totp.find((f) => f.status === "verified") ?? null;
}

export function TwoStep() {
  const [factor, setFactor] = useState<Factor | null>();
  const [enrollment, setEnrollment] = useState<Enrollment>();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();

  const apply = useCallback((result: Factor | null | "error") => {
    if (result === "error") setError(ERROR_MESSAGES.unavailable);
    else setFactor(result);
  }, []);
  const load = useCallback(() => verifiedFactor().then(apply), [apply]);

  useEffect(() => {
    void verifiedFactor().then(apply);
  }, [apply]);

  async function start() {
    setError(undefined);
    // An abandoned earlier attempt leaves an unverified factor that would block a new one.
    const existing = await supabase.auth.mfa.listFactors();
    for (const stale of existing.data?.all.filter((f) => f.status === "unverified") ?? [])
      await supabase.auth.mfa.unenroll({ factorId: stale.id });
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp" });
    if (enrollError) {
      setError(authErrorMessage(enrollError));
      return;
    }
    setEnrollment({
      factorId: data.id,
      qr: svgDataUri(svgMarkupFromClient(data.totp.qr_code)),
      secret: data.totp.secret,
    });
  }

  async function verify() {
    if (!enrollment) return;
    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrollment.factorId,
      code: parsed.data,
    });
    if (verifyError) {
      setError(authErrorMessage(verifyError));
      return;
    }
    setEnrollment(undefined);
    setCode("");
    await load();
  }

  async function remove() {
    if (!factor) return;
    const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (removeError) setError(authErrorMessage(removeError));
    else await load();
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.label}>Two-step verification</Text>
      {factor === undefined ? (
        <Message>Loading…</Message>
      ) : factor ? (
        <>
          <Message>
            {"On. You'll enter a code from your authenticator app when you sign in."}
          </Message>
          <LinkButton label="Turn off" onPress={() => void remove()} />
        </>
      ) : enrollment ? (
        <>
          {isSvgDataUri(enrollment.qr) ? (
            <Image
              source={{ uri: enrollment.qr }}
              accessibilityLabel="QR code for your authenticator app"
              style={{
                width: 180,
                height: 180,
                backgroundColor: colors.foreground,
                borderRadius: 4,
              }}
            />
          ) : null}
          <Message>{"Can't scan? Enter this key:"}</Message>
          <Text selectable style={styles.label}>
            {enrollment.secret}
          </Text>
          <Field
            label="Code from the app"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, ""))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
          />
          <Button label="Turn on" onPress={() => void verify()} />
        </>
      ) : (
        <>
          <Message>Off. Add an authenticator app to protect your account.</Message>
          <Button label="Set up" onPress={() => void start()} />
        </>
      )}
      {error ? <Message tone="error">{error}</Message> : null}
    </View>
  );
}
