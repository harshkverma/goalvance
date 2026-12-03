import { env } from "@/lib/env";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { useCredits } from "@/api/account";
import { PressableScale, Text } from "./ui";

export function CreditPill() {
  const t = useTheme();
  const { data } = useCredits();
  const low = (data?.total ?? 1) <= 3;
  return (
    <PressableScale
      onPress={() => router.push("/store")}
      accessibilityRole="button"
      accessibilityLabel={env.enablePurchases ? `${data?.total ?? 0} AI credits. Get more` : `${data?.total ?? 0} of ${data?.free_daily ?? 10} daily AI credits remaining. View balance`}
      style={{
        flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17,
        backgroundColor: low ? t.colors.flameSoft : t.colors.primarySoft,
      }}
    >
      <Ionicons name="sparkles" size={15} color={low ? t.colors.flame : t.colors.primary} />
      <Text variant="caption" color={low ? "flame" : "primary"} style={{ fontVariant: ["tabular-nums"] }}>
        {data?.total ?? "–"}
      </Text>
      <Ionicons name={env.enablePurchases ? "add-circle" : "information-circle-outline"} size={16} color={low ? t.colors.flame : t.colors.primary} />
    </PressableScale>
  );
}
