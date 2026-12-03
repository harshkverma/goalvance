// AI credits: free monthly allowance, rewarded ads (+N, daily cap), and in-app purchase packs.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@/theme/ThemeProvider";
import { useCredits, usePollCredits } from "@/api/account";
import { useIsPlus } from "@/api/plan";
import { router } from "expo-router";
import { useUserId } from "@/providers/AuthProvider";
import { useRewardedAd } from "@/lib/ads";
import { CREDITS_BY_PRODUCT, getCreditPackages, purchasePackage } from "@/lib/purchases";
import { haptics } from "@/lib/haptics";
import { Button, Card, PressableScale, Text } from "@/components/ui";

export default function Store() {
  const t = useTheme();
  const userId = useUserId();
  const { data: credits, refetch } = useCredits();
  const isPlus = useIsPlus();
  const poll = usePollCredits();
  const [packages, setPackages] = useState<PurchasesPackage[] | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [crediting, setCrediting] = useState(false);

  useEffect(() => {
    getCreditPackages().then(setPackages).catch(() => setPackages([]));
  }, []);

  const waitForCredit = useCallback(async () => {
    setCrediting(true);
    try {
      const fresh = await poll(credits?.total ?? 0);
      if (fresh) haptics.success();
      else {
        await refetch();
        Alert.alert("Reward pending", "Credits are added after server verification. Test ads may not send a verified reward. Check your balance again later.");
      }
    } catch (e) {
      Alert.alert("Balance unavailable", "Could not refresh your credits. Please check again later.");
    } finally {
      setCrediting(false);
    }
  }, [credits?.total]);

  const ad = useRewardedAd(userId, waitForCredit);

  const buy = async (pkg: PurchasesPackage) => {
    setBuying(pkg.identifier);
    try {
      const r = await purchasePackage(pkg);
      if (r.status === "purchased") await waitForCredit();
    } catch (e) {
      Alert.alert("Purchase failed", (e as Error).message);
    } finally {
      setBuying(null);
    }
  };

  const adsLeft = credits?.ads_left_today ?? 0;

  return (
    <ScrollView style={{ backgroundColor: t.colors.background }} contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48 }}>
      <LinearGradient colors={t.dark ? ["#2A2A72", "#3D2A7A"] : ["#5B5BF7", "#8B5CF6"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ borderRadius: 28, padding: 22, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="sparkles" size={20} color="#FFF" />
          <Text variant="caption" color="rgba(255,255,255,0.85)">YOUR BALANCE</Text>
          {crediting && <ActivityIndicator color="#FFF" size="small" />}
        </View>
        <Text variant="display" color="white">{credits?.total ?? "–"} credits</Text>
        <Text variant="caption" color="rgba(255,255,255,0.85)">
          {credits ? `${credits.free} monthly · ${credits.bonus} bonus · refills ${new Date(credits.resets_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : " "}
        </Text>
        <Text variant="caption" color="rgba(255,255,255,0.7)">1 credit = 1 coach message. Tracking progress is always free.</Text>
      </LinearGradient>

      {!isPlus && (
        <PressableScale onPress={() => router.push({ pathname: "/subscription", params: { reason: "credits" } })}
          style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 22, backgroundColor: t.colors.primarySoft }}>
          <Ionicons name="diamond" size={22} color={t.colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Get 300 messages every month</Text>
            <Text variant="caption" color="muted">Plus also includes Streak Shields and insights</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.colors.primary} />
        </PressableScale>
      )}

      {!isPlus && <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: t.colors.successSoft, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="play" size={22} color={t.colors.success} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Watch a short ad</Text>
          <Text variant="caption" color="muted">+{credits?.ad_reward ?? 3} credits · {adsLeft} left today</Text>
        </View>
        <Button
          title={ad.status === "loading" ? "Loading" : ad.status === "error" ? "Retry" : "Watch"}
          size="sm" variant="secondary"
          disabled={crediting || adsLeft <= 0 || ad.status === "loading" || ad.status === "showing"}
          onPress={() => (ad.status === "error" ? ad.retry() : ad.show())}
        />
      </Card>}

      <Text variant="headline" style={{ marginTop: 6 }}>Credit packs</Text>
      {packages === null ? <ActivityIndicator color={t.colors.primary} /> : packages.length === 0 ? (
        <Text color="muted">Packs aren't available right now. Please try again later.</Text>
      ) : packages.map((pkg, i) => {
        const amount = CREDITS_BY_PRODUCT[pkg.product.identifier];
        const best = i === packages.length - 1 && packages.length > 1;
        return (
          <PressableScale key={pkg.identifier} onPress={() => buy(pkg)} disabled={!!buying}
            accessibilityLabel={`${pkg.product.title} for ${pkg.product.priceString}`}
            style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 22,
              backgroundColor: t.colors.surface, borderWidth: best ? 2 : 0, borderColor: t.colors.primary, ...t.shadow }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: t.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="sparkles" size={22} color={t.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{amount ? `${amount} credits` : pkg.product.title}</Text>
              <Text variant="caption" color="muted" numberOfLines={1}>{pkg.product.description || "Never expire"}</Text>
            </View>
            {best && <View style={{ position: "absolute", top: -10, right: 16, backgroundColor: t.colors.primary, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text variant="micro" color="white">BEST VALUE</Text>
            </View>}
            {buying === pkg.identifier ? <ActivityIndicator color={t.colors.primary} /> :
              <Text variant="headline" color="primary">{pkg.product.priceString}</Text>}
          </PressableScale>
        );
      })}

      <Text variant="caption" color="subtle" align="center" style={{ marginTop: 8 }}>
        Purchased and ad credits never expire. Payments are processed by the App Store / Google Play.
      </Text>
    </ScrollView>
  );
}
