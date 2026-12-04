import type { ComponentRef } from "react";
// Share Studio: live preview of a story card, theme picker, and one-tap sharing to
// Instagram Stories, WhatsApp, Facebook Stories, or anywhere else; plus Save to Photos.
// Params: type=streak|completed&goalId=… | type=milestone&goalId=…&milestoneId=… | type=badge&code=…[&goalId=…]
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, useWindowDimensions, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";
import { useCheckIns, useGoal } from "@/api/goals";
import { useBadgeDefinitions, useMyBadges, useProfile } from "@/api/account";
import { localDateString, periodIndex, periodNoun, daysBetween } from "@/domain/dates";
import { metPeriods } from "@/domain/insights";
import { describeGoal } from "@/domain/whatwhen";
import { formatAmount, humanizeUntil } from "@/domain/progress";
import { useGoalMilestones } from "@/api/milestones";
import { milestoneTarget, sortMilestones } from "@/domain/milestones";
import { captureCard, saveToPhotos, shareMessage, shareTo, type Target } from "@/lib/share";
import { haptics } from "@/lib/haptics";
import { toast } from "@/stores/toast";
import {
  BadgeShareCard, CARD_H, CARD_W, CompletedShareCard, MilestoneShareCard, SHARE_THEMES, StreakShareCard,
} from "@/components/share/ShareCards";
import { IconButton, PressableScale, Text, type IconName } from "@/components/ui";

const TARGETS: { key: Target; label: string; icon: IconName; color: string }[] = [
  { key: "instagram", label: "Stories", icon: "logo-instagram", color: "#E1306C" },
  { key: "whatsapp", label: "WhatsApp", icon: "logo-whatsapp", color: "#25D366" },
  { key: "facebook", label: "Facebook", icon: "logo-facebook", color: "#1877F2" },
  { key: "more", label: "More", icon: "share-outline", color: "#6B6B80" },
];

export default function ShareStudio() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [previewHeight, setPreviewHeight] = useState(0);
  const { type = "streak", goalId = "", code = "", milestoneId = "" } =
    useLocalSearchParams<{ type?: string; goalId?: string; code?: string; milestoneId?: string }>();
  const { data: milestones } = useGoalMilestones(goalId);
  const { data: goal } = useGoal(goalId);
  const { data: checkIns = [] } = useCheckIns(goalId);
  const { data: defs = [] } = useBadgeDefinitions();
  const { data: badges = [] } = useMyBadges();
  const { data: profile } = useProfile();
  const [themeIx, setThemeIx] = useState(0);
  const [busy, setBusy] = useState<Target | "save" | null>(null);
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const theme = SHARE_THEMES[themeIx]!;
  const today = localDateString();

  // Preview scale: fit the 9:16 card in the space above the controls.
  const scale = Math.max(0, Math.min((previewHeight - 20) / CARD_H, (width - 48) / CARD_W, 1));

  const content = useMemo(() => {
    const userName = profile?.display_name;
    if (type === "badge") {
      const d = defs.find((x) => x.code === code);
      if (!d) return null;
      const earned = badges.find((b) => b.badge_code === code && (!goalId || b.goal_id === goalId));
      return { msg: shareMessage("badge", d.name),
        node: <BadgeShareCard ref={cardRef} theme={theme} name={d.name} description={d.description} tier={d.tier} icon={d.icon}
          goalTitle={earned?.goal_title} userName={userName} /> };
    }
    if (!goal) return null;
    if (type === "milestone") {
      const sorted = sortMilestones(milestones);
      const i = sorted.findIndex((m) => m.id === milestoneId);
      const m = sorted[i];
      if (!m) return null;
      return { msg: shareMessage("completed", `${m.title} (${goal.title})`),
        node: <MilestoneShareCard ref={cardRef} theme={theme} goal={goal} title={m.title} index={i + 1} total={sorted.length}
          reward={m.reward} target={milestoneTarget(goal, m)} userName={userName} /> };
    }
    if (type === "completed") {
      const days = goal.completed_at ? daysBetween(goal.created_at.slice(0, 10), goal.completed_at.slice(0, 10)) : null;
      const duration = days === null ? null : days < 1 ? "1 day" : humanizeUntil("2000-01-01", addDaysIso("2000-01-01", days));
      const w = describeGoal(goal, checkIns, today);
      const headline = goal.kind === "target"
        ? `${formatAmount(Number(goal.start_value) + Number(goal.progress_total), goal.unit)} reached`
        : `${w.what}, done`;
      return { msg: shareMessage("completed", goal.title),
        node: <CompletedShareCard ref={cardRef} theme={theme} goal={goal} headline={headline} duration={duration}
          checkIns={checkIns.length} bestStreak={goal.best_streak} userName={userName} /> };
    }
    // streak
    const period = goal.period ?? "daily";
    const met = metPeriods(goal, checkIns);
    const cur = periodIndex(today, period);
    const grid = Array.from({ length: 28 }, (_, i) => met.has(cur - 27 + i));
    const unit = periodNoun[period][0] as "day" | "week" | "month";
    return { msg: shareMessage("streak", `${goal.current_streak}-${unit} streak: ${goal.title}`),
      node: <StreakShareCard ref={cardRef} theme={theme} goal={goal} streak={goal.current_streak} best={goal.best_streak}
        unit={unit} grid={grid} userName={userName} /> };
  }, [type, code, goalId, milestoneId, milestones, goal, checkIns, defs, badges, profile, theme, today]);

  const run = async (target: Target | "save") => {
    if (!content || busy || !cardRef.current) return;
    setBusy(target);
    haptics.light();
    try {
      const uri = await captureCard(cardRef);
      if (target === "save") {
        const ok = await saveToPhotos(uri);
        toast(ok ? { message: "Saved to Photos", icon: "checkmark-circle", tone: "success" }
          : { message: "Allow photo access in Settings to save", icon: "alert-circle", tone: "error" });
      } else {
        await shareTo(target, uri, content!.msg, (note) => toast({ message: note, icon: "information-circle" }));
      }
    } catch (e) {
      toast({ message: "Couldn't share. Try again.", icon: "alert-circle", tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.dark ? "#000" : "#0B0B12", paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12, flexShrink: 0 }}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} bg="rgba(255,255,255,0.12)" tint="#FFF" size={38} />
        <Text variant="headline" color="white" style={{ flex: 1 }} align="center">Share your progress</Text>
        <IconButton icon="download-outline" label="Save to Photos" onPress={() => run("save")} bg="rgba(255,255,255,0.12)" tint="#FFF" size={38} />
      </View>

      {/* Preview */}
      <View onLayout={(event) => setPreviewHeight(event.nativeEvent.layout.height)} style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {content && scale > 0 ? (
          <Animated.View key={theme.key}
            style={{ width: CARD_W * scale, height: CARD_H * scale, borderRadius: 36 * scale, overflow: "hidden",
              shadowColor: theme.glow, shadowOpacity: 0.5, shadowRadius: 40 }}>
            <View style={{ position: "absolute", top: 0, left: 0, width: CARD_W, height: CARD_H, transform: [{ scale }], transformOrigin: "top left" }}>
              {content.node}
            </View>
          </Animated.View>
        ) : <ActivityIndicator color="#FFF" />}
      </View>

      {/* Themes */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0, height: 88 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
        {SHARE_THEMES.map((th, i) => (
          <PressableScale key={th.key} onPress={() => setThemeIx(i)} accessibilityLabel={`${th.name} style`}
            style={{ alignItems: "center", gap: 6 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, overflow: "hidden", borderWidth: 2.5,
              borderColor: i === themeIx ? "#FFFFFF" : "transparent" }}>
              <View style={{ flex: 1, backgroundColor: th.bg[1] }}>
                <View style={{ position: "absolute", right: -6, bottom: -6, width: 30, height: 30, borderRadius: 15, backgroundColor: th.bg[2] }} />
              </View>
            </View>
            <Text variant="micro" color={i === themeIx ? "#FFFFFF" : "rgba(255,255,255,0.5)"}>{th.name}</Text>
          </PressableScale>
        ))}
      </ScrollView>

      {/* Targets */}
      <Animated.View entering={FadeIn} style={{ flexDirection: "row", justifyContent: "space-around", paddingHorizontal: 16,
        flexShrink: 0, paddingTop: 6, paddingBottom: insets.bottom + 14 }}>
        {TARGETS.map((x) => (
          <PressableScale key={x.key} onPress={() => run(x.key)} disabled={!content || !!busy} accessibilityLabel={`Share to ${x.label}`}
            style={{ alignItems: "center", gap: 8, width: 76 }}>
            <View style={{ width: 58, height: 58, borderRadius: 20, backgroundColor: x.key === "more" ? "rgba(255,255,255,0.14)" : x.color,
              alignItems: "center", justifyContent: "center" }}>
              {busy === x.key ? <ActivityIndicator color="#FFF" /> : <Ionicons name={x.icon} size={28} color="#FFF" />}
            </View>
            <Text variant="caption" color="rgba(255,255,255,0.85)">{x.label}</Text>
          </PressableScale>
        ))}
      </Animated.View>
    </View>
  );
}

function addDaysIso(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
