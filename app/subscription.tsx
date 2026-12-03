// Goalvance Plus: paywall for free users, plan management for subscribers.
// Store-review requirements covered: clear price + billing period, trial terms, auto-renew
// disclosure, Restore Purchases, and links to Terms of Use (EULA) and Privacy Policy.
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Platform, ScrollView, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import type { PurchasesPackage } from "react-native-purchases";
import { useTheme } from "@/theme/ThemeProvider";
import { usePlan, useSyncPlan } from "@/api/plan";
import { env } from "@/lib/env";
import {
  formatMoney, freeTrialLabel, freeTrialPhrase, getPlusPackages, hasPlus, openManageSubscriptions, purchasePackage, restorePurchases,
  type PlusPackages,
} from "@/lib/purchases";
import { haptics } from "@/lib/haptics";
import { toast } from "@/stores/toast";
import { shade } from "@/components/progress";
import { Button, IconButton, PressableScale, Text, type IconName } from "@/components/ui";

const FEATURES: { icon: IconName; title: string; body: string; key: string }[] = [
  { key: "credits", icon: "sparkles", title: "300 AI coach messages / month", body: "Plan, adjust and log by chat. Free includes 10." },
  { key: "shield", icon: "shield-checkmark", title: "Streak Shields", body: "2 a month to save a streak after a missed day." },
  { key: "insights", icon: "analytics", title: "Advanced insights", body: "12-period trends, completion rate and best days." },
  { key: "accent", icon: "color-palette", title: "Custom accent colors", body: "Make Goalvance yours." },
];

const HEADLINES: Record<string, string> = {
  credits: "Keep talking to your coach",
  shield: "Never lose a streak to one bad day",
  insights: "See what's really working",
  accent: "Make Goalvance yours",
};

export default function Subscription() {
  if (!env.enablePurchases) return <Redirect href="/(tabs)/profile" />;
  return <SubscriptionContent />;
}

function SubscriptionContent() {
  const { data: plan, isLoading } = usePlan();
  if (isLoading || !plan) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator /></View>;
  }
  return plan.is_plus ? <ManagePlan /> : <Paywall />;
}

// ---------------------------------------------------------------------------
function Paywall() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const sync = useSyncPlan();
  const [pkgs, setPkgs] = useState<PlusPackages | null>(null);
  const [selected, setSelected] = useState<"annual" | "monthly">("annual");
  const [busy, setBusy] = useState<"buy" | "restore" | null>(null);

  useEffect(() => {
    getPlusPackages().then((p) => {
      setPkgs(p);
      if (!p.annual && p.monthly) setSelected("monthly");
    }).catch(() => setPkgs({ annual: null, monthly: null }));
  }, []);

  const pkg: PurchasesPackage | null = pkgs ? pkgs[selected] : null;
  const trial = freeTrialLabel(pkg);
  const savings = useMemo(() => {
    if (!pkgs?.annual || !pkgs.monthly) return null;
    const pct = 1 - pkgs.annual.product.price / (pkgs.monthly.product.price * 12);
    return pct >= 0.05 ? Math.round(pct * 100) : null;
  }, [pkgs]);

  const finish = async () => {
    await sync.mutateAsync().catch(() => { /* webhook will catch up */ });
    haptics.success();
    toast({ message: "Welcome to Goalvance Plus!", icon: "sparkles", tone: "success" });
    router.back();
  };

  const buy = async () => {
    if (!pkg) return;
    setBusy("buy");
    try {
      const r = await purchasePackage(pkg);
      if (r.status === "purchased" && hasPlus(r.customerInfo)) await finish();
    } catch (e) {
      Alert.alert("Purchase didn't go through", (e as Error).message || "Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy("restore");
    try {
      if (await restorePurchases()) await finish();
      else Alert.alert("Nothing to restore", "We couldn't find an active Goalvance Plus subscription for this store account.");
    } catch (e) {
      Alert.alert("Restore failed", (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const store = Platform.OS === "ios" ? "App Store" : "Google Play";
  const priceLine = pkg
    ? `${freeTrialPhrase(pkg) ? `Free for ${freeTrialPhrase(pkg)}, then ` : ""}${pkg.product.priceString} per ${selected === "annual" ? "year" : "month"}.`
    : "";
  const ordered = reason ? [...FEATURES].sort((a, b) => (a.key === reason ? -1 : b.key === reason ? 1 : 0)) : FEATURES;

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 220 }} showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={[t.colors.primary, shade(t.colors.primary, 0.35), t.colors.background]}
          locations={[0, 0.55, 1]}
          style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 36, alignItems: "center", gap: 12 }}
        >
          <View style={{ alignSelf: "stretch", flexDirection: "row", justifyContent: "flex-end" }}>
            <IconButton icon="close" label="Close" onPress={() => router.back()} bg="rgba(255,255,255,0.18)" tint="#FFFFFF" size={36} />
          </View>
          <Animated.View entering={FadeInUp.springify().damping(14)}
            style={{ width: 84, height: 84, borderRadius: 28, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center",
              borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" }}>
            <Ionicons name="diamond" size={40} color="#FFFFFF" />
          </Animated.View>
          <Text variant="micro" color="rgba(255,255,255,0.85)" style={{ letterSpacing: 2 }}>GOALVANCE PLUS</Text>
          <Text variant="caption" color="rgba(255,255,255,0.85)" align="center">Goals and tracking are free forever. Plus supercharges your AI coach.</Text>
          <Text variant="display" color="white" align="center" style={{ fontSize: 30, lineHeight: 36 }}>
            {HEADLINES[reason ?? ""] ?? "Your AI coach, without limits"}
          </Text>
        </LinearGradient>

        <View style={{ paddingHorizontal: 20, gap: 14, marginTop: -8 }}>
          {ordered.map((f, i) => (
            <Animated.View key={f.key} entering={FadeInDown.delay(80 + i * 60)} style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={f.icon} size={22} color={t.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{f.title}</Text>
                <Text variant="caption" color="muted">{f.body}</Text>
              </View>
            </Animated.View>
          ))}

          <View style={{ gap: 10, marginTop: 10 }}>
            {pkgs === null ? <ActivityIndicator color={t.colors.primary} /> : !pkgs.annual && !pkgs.monthly ? (
              <Text color="muted" align="center">Plans aren't available right now. Please check your connection and try again.</Text>
            ) : (
              <>
                {pkgs.annual && (
                  <PlanOption selected={selected === "annual"} onPress={() => setSelected("annual")}
                    title="Yearly" badge={savings ? `SAVE ${savings}%` : undefined}
                    price={pkgs.annual.product.priceString} per="/year"
                    sub={`${formatMoney(pkgs.annual.product.price / 12, pkgs.annual.product.currencyCode)}/month${freeTrialLabel(pkgs.annual) ? ` · ${freeTrialLabel(pkgs.annual)} free trial` : ""}`} />
                )}
                {pkgs.monthly && (
                  <PlanOption selected={selected === "monthly"} onPress={() => setSelected("monthly")}
                    title="Monthly" price={pkgs.monthly.product.priceString} per="/month"
                    sub={freeTrialLabel(pkgs.monthly) ? `${freeTrialLabel(pkgs.monthly)} free trial` : "Cancel anytime"} />
                )}
              </>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Sticky purchase area */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14,
        paddingBottom: insets.bottom + 10, backgroundColor: t.colors.background, borderTopWidth: 1, borderTopColor: t.colors.border, gap: 8 }}>
        <Button
          title={trial ? `Start ${trial} free trial` : "Continue"}
          size="lg" onPress={buy} loading={busy === "buy"} disabled={!pkg || !!busy}
        />
        <Text variant="micro" color="subtle" align="center" style={{ lineHeight: 15 }}>
          {priceLine} Renews automatically until cancelled. Cancel anytime in your {store} account settings
          at least 24 hours before the end of the current period.
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 18 }}>
          <Text variant="caption" color="primary" onPress={restore}>{busy === "restore" ? "Restoring…" : "Restore"}</Text>
          <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.termsUrl)}>Terms</Text>
          <Text variant="caption" color="primary" onPress={() => Linking.openURL(env.privacyUrl)}>Privacy</Text>
        </View>
      </View>
    </View>
  );
}

function PlanOption({ selected, onPress, title, price, per, sub, badge }:
  { selected: boolean; onPress: () => void; title: string; price: string; per: string; sub: string; badge?: string }) {
  const t = useTheme();
  return (
    <PressableScale onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}, ${price} ${per}. ${sub}`}
      style={{
        flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 20,
        backgroundColor: selected ? t.colors.primarySoft : t.colors.surface,
        borderWidth: 2, borderColor: selected ? t.colors.primary : t.colors.border,
      }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: selected ? t.colors.primary : t.colors.textSubtle,
        alignItems: "center", justifyContent: "center" }}>
        {selected && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.colors.primary }} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text variant="headline">{title}</Text>
          {badge && (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: t.colors.success }}>
              <Text variant="micro" color="white">{badge}</Text>
            </View>
          )}
        </View>
        <Text variant="caption" color="muted">{sub}</Text>
      </View>
      <Text variant="headline">{price}<Text variant="caption" color="muted">{per}</Text></Text>
    </PressableScale>
  );
}

// ---------------------------------------------------------------------------
function ManagePlan() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { data: plan } = usePlan();
  const sync = useSyncPlan();
  if (!plan) return null;

  const date = plan.expires_at ? new Date(plan.expires_at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : null;
  const status = plan.lifetime ? "Lifetime access"
    : plan.period_type === "trial" ? `Free trial · ${plan.will_renew ? "first charge" : "ends"} ${date}`
    : plan.will_renew ? `Renews ${date}` : `Ends ${date}`;
  const billing = plan.product?.includes("annual") || plan.product?.includes("year") ? "Yearly" : plan.product ? "Monthly" : "";
  const storeName = plan.store === "app_store" ? "App Store" : plan.store === "play_store" ? "Google Play" : null;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.colors.background }}
      contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, gap: 16, paddingBottom: insets.bottom + 40 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text variant="title">Subscription</Text>
        <IconButton icon="close" label="Close" onPress={() => router.back()} size={36} />
      </View>

      <LinearGradient colors={[t.colors.primary, shade(t.colors.primary, 0.35)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ borderRadius: 28, padding: 22, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="diamond" size={20} color="#FFFFFF" />
          <Text variant="micro" color="rgba(255,255,255,0.85)" style={{ letterSpacing: 1.5 }}>ACTIVE</Text>
        </View>
        <Text variant="title" color="white">Goalvance Plus{billing ? ` · ${billing}` : ""}</Text>
        <Text color="rgba(255,255,255,0.85)">{status}</Text>
        {!plan.will_renew && !plan.lifetime && (
          <Text variant="caption" color="#FFE2A8">Auto-renew is off. You'll keep Plus until {date}.</Text>
        )}
      </LinearGradient>

      <View style={{ backgroundColor: t.colors.surface, borderRadius: 22, padding: 16, gap: 14, ...t.shadow }}>
        <Text variant="headline">Your benefits</Text>
        {FEATURES.map((f) => (
          <View key={f.key} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <Ionicons name="checkmark-circle" size={20} color={t.colors.success} />
            <Text style={{ flex: 1 }}>{f.title}</Text>
          </View>
        ))}
        <Text variant="caption" color="muted">Streak Shields left this month: {plan.shields_left} of {plan.shields_per_month}</Text>
      </View>

      {!plan.lifetime && (
        <Button title="Manage subscription" icon="open-outline" variant="secondary" onPress={openManageSubscriptions} />
      )}
      <Button title="Refresh status" variant="ghost" loading={sync.isPending}
        onPress={() => sync.mutate(undefined, { onSuccess: () => toast({ message: "Subscription status updated", icon: "checkmark-circle" }) })} />
      <Text variant="caption" color="subtle" align="center">
        {storeName ? `Billing is handled by ${storeName}. ` : ""}To cancel or change plans, use Manage subscription.
        Deleting your Goalvance account does not cancel a subscription.
      </Text>
    </ScrollView>
  );
}
