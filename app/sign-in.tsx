import { useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as AppleAuthentication from "expo-apple-authentication";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { AuthCancelled, signInWithApple, signInWithGoogle } from "@/lib/auth";
import { env } from "@/lib/env";
import { BadgeMedal } from "@/components/BadgeMedal";
import { Logo } from "@/components/Logo";
import { Button, PressableScale, Text, TextField, type IconName } from "@/components/ui";

import { supabase } from "@/lib/supabase";
import { router } from "expo-router";

type Provider = "apple" | "google";
type Mode = "welcome" | "signup" | "signin" | "verify";

export default function SignIn() {
  const t = useTheme();
  const [busy, setBusy] = useState<Provider | null>(null);

  const [mode, setMode] = useState<Mode>("welcome");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [message, setMessage] = useState("");
  const changeMode = (next: Mode) => {
    setMode(next); setPassword(""); setConfirm(""); setCode(""); setMessage("");
  };
  const submitEmail = async () => {
    if (emailBusy) return;
    const address = email.trim().toLowerCase();
    setMessage("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setMessage("Enter a valid email address."); return; }
    if (mode === "signup" && (password.length < 8 || password !== confirm)) {
      setMessage("Use at least 8 characters and make sure both passwords match."); return;
    }
    if (mode === "signin" && !password) { setMessage("Enter your password."); return; }
    if (mode === "verify" && !/^\d{6,10}$/.test(code.trim())) { setMessage("Enter the verification code from your email."); return; }
    setEmailBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: address, password });
        if (error) throw error;
        if (!data.session) { setEmail(address); changeMode("verify"); }
      } else if (mode === "verify") {
        const { error } = await supabase.auth.verifyOtp({ email: address, token: code.trim(), type: "email" });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error?.code === "email_not_confirmed") {
          const { error: resendError } = await supabase.auth.resend({ type: "signup", email: address });
          if (resendError) throw resendError;
          changeMode("verify");
        } else if (error) throw error;
      }
    } catch (e) {
      if (__DEV__) console.log("Email authentication failed", (e as { code?: string })?.code);
      setMessage(mode === "signin" ? "Could not sign in. Check your email and password and try again." : mode === "verify" ? "That code could not be verified. Check it or request a new code." : "Could not create your account. Check your details or try signing in instead.");
    } finally { setEmailBusy(false); }
  };
  const resend = async () => {
    if (emailBusy) return;
    setEmailBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: email.trim().toLowerCase() });
      if (error) throw error;
      setMessage("If verification is pending, a new code has been requested.");
    } catch { setMessage("Could not request a new code. Please try again shortly."); }
    finally { setEmailBusy(false); }
  };

  const run = async (p: Provider) => {
    setBusy(p);
    try {
      await ({ apple: signInWithApple, google: signInWithGoogle }[p])();
    } catch (e) {
      if (!(e instanceof AuthCancelled)) Alert.alert("Sign-in failed", "Please try again.");
    } finally {
      setBusy(null);
    }
  };

  if (mode !== "welcome") return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 16 }}>
          <Button title="Back" icon="chevron-back" variant="ghost" disabled={emailBusy} onPress={() => changeMode("welcome")} />
          <Text variant="display">{mode === "signup" ? "Create your account" : mode === "verify" ? "Verify your email" : "Welcome back"}</Text>
          <Text color="muted">{mode === "verify" ? `Enter the code sent to ${email}.` : "Your goals, plans and progress in one place."}</Text>
          {mode !== "verify" ? <>
            <TextField label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" editable={!emailBusy} />
            <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === "signup" ? "new-password" : "current-password"} editable={!emailBusy} />
            {mode === "signup" && <TextField label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoComplete="new-password" editable={!emailBusy} />}
          </> : <TextField label="Verification code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" editable={!emailBusy} />}
          {!!message && <Text color="muted" accessibilityLiveRegion="polite">{message}</Text>}
          <Button title={mode === "signup" ? "Create account" : mode === "verify" ? "Verify email" : "Sign in"} loading={emailBusy} onPress={submitEmail} />
          {mode === "verify" ? <Button title="Resend code" variant="ghost" disabled={emailBusy} onPress={resend} /> : <Button title={mode === "signup" ? "Already have an account? Sign in" : "New to Goalvance? Create account"} variant="ghost" disabled={emailBusy} onPress={() => changeMode(mode === "signup" ? "signin" : "signup")} />}
          {mode === "signin" && <Button title="Forgot password?" variant="ghost" disabled={emailBusy} onPress={() => router.push("/auth/recovery")} />}
          <Text variant="caption" color="subtle" align="center">By continuing you agree to our <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.termsUrl)}>Terms</Text> and <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.privacyUrl)}>Privacy Policy</Text>.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <LinearGradient
        colors={t.dark ? ["#1B1B4A", t.colors.background] : ["#E4E4FF", t.colors.background]}
        style={{ position: "absolute", inset: 0, height: "65%" }}
      />
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, justifyContent: "space-between", gap: 24 }}>
        <Animated.View entering={FadeInUp.duration(600)} style={{ alignItems: "center", marginTop: 24, gap: 16 }}>
          <Logo width={150} />
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
            <View style={{ marginRight: -14, transform: [{ rotate: "-12deg" }, { translateY: 14 }] }}><BadgeMedal tier="silver" icon="flame" size={74} /></View>
            <View style={{ zIndex: 2 }}><BadgeMedal tier="gold" icon="medal" size={100} label="30" /></View>
            <View style={{ marginLeft: -14, transform: [{ rotate: "12deg" }, { translateY: 14 }] }}><BadgeMedal tier="diamond" icon="diamond" size={74} /></View>
          </View>
          <Text variant="display" align="center" style={{ marginTop: 24 }}>Build habits{"\n"}that stick.</Text>
          <Text color="muted" align="center" style={{ maxWidth: 300 }}>
            Tell your AI coach what you want to achieve. Get a plan, track progress, and earn streak badges.
          </Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).duration(600)} style={{ gap: 12, marginBottom: 12 }}>
          {Platform.OS === "ios" ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={t.dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={28}
              style={{ height: 56, opacity: busy ? 0.6 : 1 }}
              onPress={() => !busy && run("apple")}
            />
          ) : null}
          <ProviderButton icon="logo-google" label="Continue with Google" loading={busy === "google"} disabled={!!busy} onPress={() => run("google")} />
          <ProviderButton icon="mail-outline" label="Create account with email" disabled={!!busy} onPress={() => changeMode("signup")} />
          <Button title="Already have an account? Sign in" variant="ghost" disabled={!!busy} onPress={() => changeMode("signin")} />
          {Platform.OS !== "ios" && (
            <ProviderButton icon="logo-apple" label="Continue with Apple" loading={busy === "apple"} disabled={!!busy} onPress={() => run("apple")} />
          )}
          <Text variant="caption" color="subtle" align="center" style={{ marginTop: 8 }}>
            By continuing you agree to our{" "}
            <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.termsUrl)}>Terms</Text> and{" "}
            <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.privacyUrl)}>Privacy Policy</Text>.
          </Text>
        </Animated.View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function ProviderButton({ icon, label, onPress, loading, disabled, tint }:
  { icon: IconName; label: string; onPress: () => void; loading?: boolean; disabled?: boolean; tint?: string }) {
  const t = useTheme();
  return (
    <PressableScale onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={{
        height: 56, borderRadius: 28, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border,
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, opacity: disabled && !loading ? 0.6 : 1,
      }}>
      <Ionicons name={loading ? "hourglass-outline" : icon} size={20} color={tint ?? t.colors.text} />
      <Text variant="bodyStrong">{loading ? "Signing in…" : label}</Text>
    </PressableScale>
  );
}
