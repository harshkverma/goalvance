// Profile hub: identity, plan, stats, achievements preview, settings, subscription, legal, data controls.
import { Alert, Linking, Platform, ScrollView, Share, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import Constants from "expo-constants";
import * as StoreReview from "expo-store-review";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { useBadgeDefinitions, useCredits, useDeleteAccount, useMyBadges, useProfile } from "@/api/account";
import { exportMyData, usePlan, useResetData } from "@/api/plan";
import { useGoals } from "@/api/goals";
import { useAuth } from "@/providers/AuthProvider";
import { signOut } from "@/lib/auth";
import { env } from "@/lib/env";
import { openManageSubscriptions } from "@/lib/purchases";
import { toast } from "@/stores/toast";
import { BadgeMedal } from "@/components/BadgeMedal";
import { shade } from "@/components/progress";
import { PressableScale, Screen, Text, type IconName } from "@/components/ui";
import { Group, Row } from "@/components/List";

export default function ProfileScreen() {
  const t = useTheme();
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const { data: plan } = usePlan();
  const { data: credits } = useCredits();
  const { data: goals = [] } = useGoals();
  const { data: badges = [] } = useMyBadges();
  const { data: defs = [] } = useBadgeDefinitions();
  const reset = useResetData();
  const del = useDeleteAccount();

  const name = profile?.display_name || "Your name";
  const email = session?.user.email;
  const bestStreak = Math.max(profile?.best_activity_streak ?? 0, ...goals.map((g) => g.best_streak));
  const recentBadges = badges.slice(0, 6).map((b) => ({ b, d: defs.find((d) => d.code === b.badge_code) })).filter((x) => x.d);

  const confirmReset = () =>
    Alert.alert("Reset all progress?", "This deletes all goals, history, badges and coach chats. Your account and credits stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Reset", style: "destructive", onPress: () => reset.mutate(undefined, {
        onSuccess: () => toast({ message: "Your progress was reset", icon: "refresh" }),
        onError: () => toast({ message: "Couldn't reset. Try again.", tone: "error", icon: "alert-circle" }),
      }) },
    ]);

  const confirmDelete = () => {
    const subNote = env.enablePurchases && plan?.is_plus && plan.will_renew
      ? `\n\nYou have an active subscription. Deleting your account does NOT cancel it. Cancel it in your ${Platform.OS === "ios" ? "App Store" : "Google Play"} settings first.`
      : "";
    Alert.alert(
      "Delete account permanently?",
      `This deletes your profile, goals, progress, badges, chats and credits. This can't be undone.${subNote}`,
      [
        { text: "Cancel", style: "cancel" },
        ...(subNote ? [{ text: "Manage subscription", onPress: openManageSubscriptions }] : []),
        { text: "Delete", style: "destructive", onPress: () => del.mutate(undefined, {
          onError: () => Alert.alert("Couldn't delete account", `Please try again or contact ${env.supportEmail}.`),
        }) },
      ],
    );
  };

  const exportData = () => exportMyData().catch(() => toast({ message: "Export failed. Try again.", tone: "error", icon: "alert-circle" }));

  const rate = async () => {
    if (await StoreReview.hasAction()) return StoreReview.requestReview();
    const url = Platform.OS === "ios"
      ? `https://apps.apple.com/app/id${env.appStoreId}?action=write-review`
      : `https://play.google.com/store/apps/details?id=${env.playPackage}`;
    Linking.openURL(url);
  };

  const shareApp = () => Share.share({
    message: `I'm building better habits with Goalvance — an AI coach that turns goals into plans. ${
      Platform.OS === "ios" && env.appStoreId ? `https://apps.apple.com/app/id${env.appStoreId}` : `https://play.google.com/store/apps/details?id=${env.playPackage}`}`,
  });

  return (
    <Screen contentStyle={{ paddingBottom: 140 }}>
      <Text variant="title">Profile</Text>

      {/* Identity */}
      <PressableScale onPress={() => router.push("/profile/edit")} accessibilityLabel="Edit profile"
        style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 24, backgroundColor: t.colors.surface, ...t.shadow }}>
        {profile?.avatar_url
          ? <Image source={{ uri: profile.avatar_url }} style={{ width: 64, height: 64, borderRadius: 32 }} contentFit="cover" transition={200} />
          : <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.colors.primary, alignItems: "center", justifyContent: "center" }}>
              <Text variant="title" color="white">{initials(profile?.display_name)}</Text>
            </View>}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text variant="headline" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Text>
            {env.enablePurchases && plan?.is_plus && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: t.colors.primary }}>
                <Ionicons name="diamond" size={10} color="#FFF" /><Text variant="micro" color="white">PLUS</Text>
              </View>
            )}
          </View>
          {email && <Text variant="caption" color="muted" numberOfLines={1}>{email}</Text>}
          <Text variant="caption" color="primary">Edit profile</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.colors.textSubtle} />
      </PressableScale>

      {/* Plan */}
      {env.enablePurchases && plan && !plan.is_plus ? (
        <PressableScale onPress={() => router.push("/subscription")} accessibilityLabel="Upgrade to Goalvance Plus">
          <LinearGradient colors={[t.colors.primary, shade(t.colors.primary, 0.35)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={{ borderRadius: 24, padding: 18, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="diamond" size={24} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="headline" color="white">Upgrade to Goalvance Plus</Text>
              <Text variant="caption" color="rgba(255,255,255,0.85)">300 AI coach messages · Streak Shields · Insights</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          </LinearGradient>
        </PressableScale>
      ) : null}

      {/* Stats */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Stat icon="flag" label="Goals" value={goals.length} />
        <Stat icon="flame" label="Best streak" value={bestStreak} tint={t.colors.flame} />
        <Stat icon="trophy" label="Badges" value={badges.length} tint="#E59A1C" />
      </View>

      {/* Achievements preview */}
      <PressableScale onPress={() => router.push("/badges")} accessibilityLabel="See all badges"
        style={{ padding: 16, borderRadius: 24, backgroundColor: t.colors.surface, gap: 12, ...t.shadow }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text variant="headline">Recent badges</Text>
          <Text variant="caption" color="primary">See all</Text>
        </View>
        {recentBadges.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
            {recentBadges.map(({ b, d }) => (
              <View key={b.id} style={{ alignItems: "center", gap: 6, width: 64 }}>
                <BadgeMedal tier={d!.tier} icon={d!.icon} size={52} />
                <Text variant="micro" color="muted" numberOfLines={1} align="center">{d!.name}</Text>
              </View>
            ))}
          </ScrollView>
        ) : <Text variant="caption" color="muted">Log your first check-in to earn a badge.</Text>}
      </PressableScale>

      <Group title="Account">
        <Row icon="person-outline" label="Personal info" onPress={() => router.push("/profile/edit")} />
        {env.enablePurchases && <Row icon="diamond-outline" label="Subscription" value={plan?.is_plus ? "Plus" : "Free"} onPress={() => router.push("/subscription")} />}
        <Row icon="sparkles-outline" label={env.enablePurchases ? "AI credits" : "Daily AI credits"} value={credits ? (env.enablePurchases ? String(credits.total) : `${credits.total} / ${credits.free_daily ?? 10}`) : undefined} onPress={() => router.push("/store")} last />
      </Group>

      <Group title="App">
        <Row icon="settings-outline" label="Settings" onPress={() => router.push("/settings")} />
        <Row icon="star-outline" label="Rate Goalvance" onPress={rate} />
        <Row icon="share-social-outline" label="Share Goalvance" onPress={shareApp} last />
      </Group>

      <Group title="Support & legal">
        <Row icon="help-buoy-outline" label="Help & feedback" onPress={() => { void Linking.openURL(`mailto:${env.supportEmail}?subject=Goalvance%20feedback`).catch(() => Alert.alert("Email support", `No email app is available on this device. Contact: ${env.supportEmail}`, [{ text: "OK" }, { text: "Share address", onPress: () => { void Share.share({ message: env.supportEmail }).catch(() => {}); } }])); }} />
        <Row icon="shield-checkmark-outline" label="Privacy Policy" onPress={() => Linking.openURL(env.privacyUrl)} />
        <Row icon="document-text-outline" label="Terms of Use" onPress={() => Linking.openURL(env.termsUrl)} last />
      </Group>

      <Group title="Your data">
        <Row icon="download-outline" label="Export my data" onPress={exportData} />
        <Row icon="refresh-outline" label="Reset all progress" onPress={confirmReset} destructive />
        <Row icon="trash-outline" label="Delete account" onPress={confirmDelete} destructive last />
      </Group>

      <PressableScale onPress={() => Alert.alert("Sign out?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Sign out", onPress: () => signOut() }])}
        style={{ height: 52, borderRadius: 26, backgroundColor: t.colors.surfaceAlt, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}>
        <Ionicons name="log-out-outline" size={19} color={t.colors.text} />
        <Text variant="bodyStrong">Sign out</Text>
      </PressableScale>
      <Text variant="caption" color="subtle" align="center">
        Goalvance {Constants.expoConfig?.version}{profile?.created_at ? ` · Member since ${new Date(profile.created_at).toLocaleDateString(undefined, { month: "short", year: "numeric" })}` : ""}
      </Text>
    </Screen>
  );
}

const initials = (n?: string | null) => (n ?? "?").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

function Stat({ icon, label, value, tint }: { icon: IconName; label: string; value: number; tint?: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, padding: 14, borderRadius: 20, backgroundColor: t.colors.surface, gap: 6, ...t.shadow }}>
      <Ionicons name={icon} size={18} color={tint ?? t.colors.primary} />
      <Text variant="number" style={{ fontSize: 22, lineHeight: 26 }}>{value}</Text>
      <Text variant="caption" color="muted">{label}</Text>
    </View>
  );
}
