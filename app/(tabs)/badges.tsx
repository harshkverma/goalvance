// Badges: an app-drawer style grid (3 per row) of everything the user has earned,
// newest first (stack order), growing as the collection grows. Locked badges sit below.
import { useMemo, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { useBadgeDefinitions, useMyBadges } from "@/api/account";
import { useGoals } from "@/api/goals";
import { nextStreakBadge } from "@/domain/progress";
import { fmtDate } from "@/domain/whatwhen";
import { BadgeMedal } from "@/components/BadgeMedal";
import { ProgressBar } from "@/components/progress";
import { EmptyState, PressableScale, Screen, Text } from "@/components/ui";
import type { BadgeDefinition } from "@/types/models";

const COLS = 3;

export default function Badges() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { data: defs = [] } = useBadgeDefinitions();
  const { data: mine = [] } = useMyBadges();
  const { data: goals = [] } = useGoals();
  const [showLocked, setShowLocked] = useState(false);

  const byCode = useMemo(() => new Map(defs.map((d) => [d.code, d])), [defs]);
  // Stack order: most recently earned first.
  const earned = useMemo(() => [...mine].sort((a, b) => b.earned_at.localeCompare(a.earned_at))
    .map((b) => ({ b, d: byCode.get(b.badge_code) })).filter((x): x is { b: typeof x.b; d: BadgeDefinition } => !!x.d), [mine, byCode]);
  const locked = useMemo(() => defs.filter((d) => !mine.some((b) => b.badge_code === d.code)), [defs, mine]);

  const upNext = useMemo(() => {
    let best: { goalTitle: string; badge: BadgeDefinition; remaining: number; progress: number } | null = null;
    for (const g of goals.filter((g) => g.status === "active")) {
      const n = nextStreakBadge(defs, g.period, g.current_streak);
      if (n && (!best || n.remaining < best.remaining)) best = { ...n, goalTitle: g.title };
    }
    return best;
  }, [goals, defs]);

  const tile = (width - 40) / COLS;

  return (
    <Screen contentStyle={{ paddingBottom: 140 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <Text variant="title">Badges</Text>
        <Text variant="caption" color="muted">{earned.length} collected</Text>
      </View>

      {upNext && (
        <PressableScale onPress={() => router.push({ pathname: "/badge/[code]", params: { code: upNext.badge.code } })}
          style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 20, backgroundColor: t.colors.surface, ...t.shadow }}>
          <BadgeMedal tier={upNext.badge.tier} icon={upNext.badge.icon} size={44} locked />
          <View style={{ flex: 1, gap: 5 }}>
            <Text variant="caption" color="muted" numberOfLines={1}>
              Next: <Text variant="caption">{upNext.badge.name}</Text> · {upNext.remaining} more · {upNext.goalTitle}
            </Text>
            <ProgressBar value={upNext.progress} height={6} color={t.colors.flame} />
          </View>
        </PressableScale>
      )}

      {earned.length === 0 ? (
        <EmptyState icon="ribbon-outline" title="Your collection starts here"
          body="Log your first check-in, hit a streak or reach a milestone. Every badge you earn lands here, newest on top." />
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}>
          {earned.map(({ b, d }, i) => (
            <Animated.View key={b.id} entering={FadeInDown.delay(Math.min(i, 15) * 30)} style={{ width: tile, padding: 4 }}>
              <PressableScale onPress={() => router.push({ pathname: "/badge/[code]", params: { code: d.code } })}
                accessibilityLabel={`${d.name}, earned ${fmtDate(b.earned_at.slice(0, 10))}`}
                style={{ alignItems: "center", gap: 6, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 22,
                  backgroundColor: t.colors.surface, ...t.shadow }}>
                <BadgeMedal tier={d.tier} icon={d.icon} size={Math.min(64, tile * 0.55)} />
                <Text variant="caption" align="center" numberOfLines={1}>{d.name}</Text>
                <Text variant="micro" color="subtle" align="center" numberOfLines={1}>
                  {b.goal_title ?? fmtDate(b.earned_at.slice(0, 10), false)}
                </Text>
                {i === 0 && (
                  <View style={{ position: "absolute", top: 8, right: 8, paddingHorizontal: 6, height: 18, borderRadius: 9, justifyContent: "center",
                    backgroundColor: t.colors.primary }}>
                    <Text variant="micro" color="white" style={{ fontSize: 9 }}>NEW</Text>
                  </View>
                )}
              </PressableScale>
            </Animated.View>
          ))}
        </View>
      )}

      {locked.length > 0 && (
        <View style={{ gap: 12 }}>
          <PressableScale onPress={() => setShowLocked((v) => !v)} accessibilityState={{ expanded: showLocked }}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
            <Ionicons name="lock-closed" size={16} color={t.colors.textMuted} />
            <Text variant="headline" style={{ flex: 1 }}>Still to unlock · {locked.length}</Text>
            <Ionicons name={showLocked ? "chevron-up" : "chevron-down"} size={18} color={t.colors.textMuted} />
          </PressableScale>
          {showLocked && (
            <Animated.View entering={FadeIn} style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}>
              {locked.map((d) => (
                <View key={d.code} style={{ width: tile, padding: 4 }}>
                  <PressableScale onPress={() => router.push({ pathname: "/badge/[code]", params: { code: d.code } })}
                    style={{ alignItems: "center", gap: 6, paddingVertical: 14, borderRadius: 22, backgroundColor: t.colors.surfaceAlt }}>
                    <BadgeMedal tier={d.tier} icon={d.icon} size={Math.min(56, tile * 0.48)} locked />
                    <Text variant="caption" color="subtle" align="center" numberOfLines={1}>{d.name}</Text>
                  </PressableScale>
                </View>
              ))}
            </Animated.View>
          )}
        </View>
      )}
    </Screen>
  );
}
