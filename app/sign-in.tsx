import { useState } from "react";
import { Alert, Linking, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as AppleAuthentication from "expo-apple-authentication";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { AuthCancelled, signInWithApple, signInWithFacebook, signInWithGoogle } from "@/lib/auth";
import { env } from "@/lib/env";
import { BadgeMedal } from "@/components/BadgeMedal";
import { PressableScale, Text, type IconName } from "@/components/ui";

type Provider = "apple" | "google" | "facebook";

export default function SignIn() {
  const t = useTheme();
  const [busy, setBusy] = useState<Provider | null>(null);

  const run = async (p: Provider) => {
    setBusy(p);
    try {
      await ({ apple: signInWithApple, google: signInWithGoogle, facebook: signInWithFacebook }[p])();
    } catch (e) {
      if (!(e instanceof AuthCancelled)) Alert.alert("Sign-in failed", (e as Error).message ?? "Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <LinearGradient
        colors={t.dark ? ["#1B1B4A", t.colors.background] : ["#E4E4FF", t.colors.background]}
        style={{ position: "absolute", inset: 0, height: "65%" }}
      />
      <SafeAreaView style={{ flex: 1, paddingHorizontal: 24, justifyContent: "space-between" }}>
        <Animated.View entering={FadeInUp.duration(600)} style={{ alignItems: "center", marginTop: 48, gap: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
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
          <ProviderButton icon="logo-facebook" label="Continue with Facebook" tint="#1877F2" loading={busy === "facebook"} disabled={!!busy} onPress={() => run("facebook")} />
          {Platform.OS !== "ios" && (
            <ProviderButton icon="logo-apple" label="Continue with Apple" loading={busy === "apple"} disabled={!!busy} onPress={() => run("apple")} />
          )}
          <Text variant="caption" color="subtle" align="center" style={{ marginTop: 8 }}>
            By continuing you agree to our{" "}
            <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.termsUrl)}>Terms</Text> and{" "}
            <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.privacyUrl)}>Privacy Policy</Text>.
          </Text>
        </Animated.View>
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
