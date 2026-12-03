import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Button, Text, TextField } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/theme/ThemeProvider";

export default function Recovery() {
  const t = useTheme();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const address = email.trim().toLowerCase();
  const send = async () => {
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setMessage("Enter a valid email address."); return; }
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(address);
      if (error) throw error;
      setSent(true);
      setMessage("If an account exists for this email, you will receive a reset code.");
    } catch { setMessage("Could not request a reset code. Please try again shortly."); }
    finally { setBusy(false); }
  };
  const reset = async () => {
    if (busy) return;
    if (!/^\d{6,10}$/.test(code.trim()) || password.length < 8 || password !== confirm) {
      setMessage("Enter your code and matching passwords of at least 8 characters."); return;
    }
    setBusy(true); setMessage("");
    let verified = false;
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: address, token: code.trim(), type: "recovery" });
      if (error || !data.session) throw error ?? new Error("No recovery session");
      verified = true;
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      setPassword(""); setConfirm(""); setCode(""); setSent(false);
      setMessage("Password updated. Return to sign in with your new password.");
    } catch {
      if (verified) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        setCode(""); setSent(false);
      }
      setMessage("Could not complete the reset. Request a new code and try again.");
    } finally { setBusy(false); }
  };
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 16 }}>
        <Button title="Back to sign in" variant="ghost" icon="chevron-back" disabled={busy} onPress={() => router.replace("/")} />
        <Text variant="display">Reset password</Text>
        <Text color="muted">{sent ? "Enter your email code and choose a new password." : "We'll send a secure reset code to your email."}</Text>
        <TextField label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy && !sent} />
        {sent && <>
          <TextField label="Reset code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" editable={!busy} />
          <TextField label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" editable={!busy} />
          <TextField label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" editable={!busy} />
        </>}
        {!!message && <Text color="muted" accessibilityLiveRegion="polite">{message}</Text>}
        <Button title={sent ? "Update password" : "Send reset code"} loading={busy} onPress={sent ? reset : send} />
        {sent && <Button title="Resend code" variant="ghost" disabled={busy} onPress={send} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
