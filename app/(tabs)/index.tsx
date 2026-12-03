// Goals: overview (today ring, streak, 7-day activity) + collapsible In Progress / Completed sections.
import { useMemo } from "react";
import { Alert, Pressable, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { usePrefs } from "@/stores/prefs";
import { useTheme } from "@/theme/ThemeProvider";
import { useGoals, useRecentCheckIns } from "@/api/goals";
import { useProfile } from "@/api/account";
import { usePlan } from "@/api/plan";
import { localDateString } from "@/domain/dates";
import { useDailyBriefing } from "@/api/briefing";
import { addGoalToCalendar } from "@/lib/calendar";
import { buildBriefing } from "@/domain/briefing";
import { GoalRow } from "@/components/GoalRow";
import { shade } from "@/components/progress";
import { Button, IconButton, PressableScale, Screen, Text } from "@/components/ui";
import type { Goal } from "@/types/models";


export default function Goals() {
  const t = useTheme();
  const today = localDateString();
  const daily = useDailyBriefing(today);
  const goals = useGoals();
  const recent = useRecentCheckIns();
  const { data: profile, refetch: refetchProfile } = useProfile();
  const { refetch: refetchPlan } = usePlan();
  const collapsed = usePrefs((s) => s.collapsed);
  const toggle = usePrefs((s) => s.toggleSection);

  const all = goals.data ?? [];
  const logs = recent.data ?? [];

  const { inProgress, completed } = useMemo(() => {
    const inProgress = all.filter((g) => g.status === "active" || g.status === "paused")
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "active" ? -1 : 1));
    const completed = all.filter((g) => g.status === "completed")
      .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
    return { inProgress, completed };
  }, [all]);
  const briefing = useMemo(() => buildBriefing(all, logs, today), [all, logs, today]);
  const review = () => router.push({ pathname: "/coach", params: { prompt: "Review my active goals and recent progress. Give me up to three realistic priorities, one practical next step for each, and a lighter fallback if I am busy. Do not change my goals unless I ask." } });

  const newGoal = () => router.push("/goal/new");

  const refreshing = goals.isRefetching || recent.isRefetching;
  const onRefresh = () => { goals.refetch(); recent.refetch(); refetchProfile(); refetchPlan(); daily.refetch(); };
  const row = (g: Goal, i: number) => (
    <Animated.View key={g.id} entering={FadeInDown.delay(Math.min(i, 8) * 50)} exiting={FadeOut.duration(150)} layout={LinearTransition.springify().damping(18)}>
      <GoalRow goal={g} recent={logs} today={today} />
    </Animated.View>
  );
  const firstName = profile?.display_name?.split(" ")[0];
  const hasAny = all.length > 0;

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.primary} />}
      contentStyle={{ paddingBottom: 140 }}>
      {/* Header */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="muted">
            {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </Text>
          <Text variant="title">{firstName ? `Welcome, ${firstName}` : "Your goals"}</Text>
        </View>
        <IconButton icon="add" label="Create a goal manually" onPress={newGoal} />
        <PressableScale onPress={() => router.push("/profile")} accessibilityLabel="Profile">
          {profile?.avatar_url
            ? <Image source={{ uri: profile.avatar_url }} style={{ width: 40, height: 40, borderRadius: 20 }} />
            : <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
                <Text variant="bodyStrong" color="primary">{(profile?.display_name ?? "?").slice(0, 1).toUpperCase()}</Text>
              </View>}
        </PressableScale>
      </View>

      {/* Free daily briefing, based on real tracking data rather than a model call. */}
      {hasAny && !goals.isLoading && !recent.isLoading && !recent.isError && !goals.isError && (
        <>
          <LinearGradient colors={t.dark ? [shade(t.colors.primary, 0.45), shade(t.colors.primary, 0.65)] : [t.colors.primary, shade(t.colors.primary, 0.3)]}
            style={{ borderRadius: 22, padding: 18, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="sparkles" size={20} color="#FFFFFF" />
              <Text variant="bodyStrong" color="white">Your daily briefing</Text>
            </View>
            <Text variant="headline" color="white">{briefing.remaining ? "Make progress at your pace." : "Take a moment to appreciate your progress."}</Text>
            <Text variant="caption" color="white">{briefing.habits ? `${briefing.met} of ${briefing.habits} current habit targets met. ` : ""}{briefing.remaining ? "Focus on one useful step at a time." : "No outstanding tracked targets right now."}</Text>
            <PressableScale onPress={review} accessibilityRole="button" accessibilityLabel="Review my plan with coach, sending costs one credit" style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 }}>
              <Text variant="bodyStrong" color="white">Review my plan</Text><Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </PressableScale>
            <Text variant="micro" color="rgba(255,255,255,0.85)">Briefing is free · Sending a coach message uses 1 credit</Text>
            {daily.data?.enabled && daily.data.summary && <View style={{ gap: 6 }}><Text variant="bodyStrong" color="white">AI planning note</Text><Text color="white">{daily.data.summary}</Text><Text variant="micro" color="white">Prepared earlier today; live progress is shown below.</Text></View>}
            {daily.data?.enabled && !daily.data.summary && <Text variant="micro" color="white">Your automatic AI note will appear when ready. Live priorities remain available.</Text>}
            {daily.data && !daily.data.enabled && <Pressable onPress={() => Alert.alert("Automatic AI briefings", "Allow Goalvance to send active goal titles, saved actions and recent progress to its AI provider once daily to prepare a planning note. No message credits are used. You can turn this off in Settings.", [{ text: "Not now", style: "cancel" }, { text: "Enable", onPress: () => daily.toggle.mutate(true, { onError: () => Alert.alert("Could not enable", "Please try again.") }) }])}><Text variant="caption" color="white">Enable automatic AI briefings</Text></Pressable>}

          </LinearGradient>
          {!!briefing.priorities.length && <View style={{ gap: 9 }}>
            <Text variant="headline">Suggested priorities</Text>
            <Text variant="caption" color="muted">Choose what fits your day. These are suggestions, not obligations.</Text>
            {briefing.priorities.map(({ goal, detail, action }) => <View key={goal.id} style={{ borderRadius: 16, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border, padding: 12, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable onPress={() => router.push(`/goal/${goal.id}`)} accessibilityRole="button" style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Ionicons name="flag-outline" size={20} color={t.colors.primary} />
                  <Text variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>{goal.title}</Text>
                </Pressable>
                <IconButton icon="calendar-outline" label={`Schedule ${goal.title}`} onPress={() => void addGoalToCalendar(goal, action)} />
                <IconButton icon="add" label={`Log progress for ${goal.title}`} onPress={() => router.push(`/log/${goal.id}`)} />
              </View>
              <Text variant="caption" color="muted">{detail}</Text>
              {action && <Text variant="caption" numberOfLines={3}>Plan suggestion: {action}</Text>}
            </View>)}
          </View>}
          <View style={{ backgroundColor: t.colors.surface, borderRadius: 18, padding: 15, gap: 8 }}>
            <Text variant="bodyStrong">Weekly activity</Text>
            <Text variant="headline">{briefing.activeDays} of 7 days active</Text>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: t.colors.surfaceAlt, overflow: "hidden" }}><View style={{ height: 6, width: `${briefing.activeDays / 7 * 100}%`, backgroundColor: t.colors.primary }} /></View>
            <Text variant="caption" color="muted">Previous 7 days: {briefing.previousDays} active. Rest days are part of a sustainable routine.</Text>
          </View>
        </>
      )}
      {(goals.isError || recent.isError) && <View style={{ gap: 8 }}><Text color="muted">Some progress could not be loaded. Try refreshing.</Text><Button title="Refresh" variant="secondary" onPress={onRefresh} /></View>}

      {goals.isLoading ? <Skeleton /> : !hasAny ? <FirstRun /> : (
        <>
          <Section title="In Progress" count={inProgress.length} open={!collapsed.inProgress} onToggle={() => toggle("inProgress")}>
            {inProgress.length ? inProgress.map(row) : (
              <Text color="muted" style={{ paddingVertical: 8 }}>Nothing in progress. Tap + to plan your next goal with your coach.</Text>
            )}
          </Section>
          <Section title="Completed" count={completed.length} open={!collapsed.completed} onToggle={() => toggle("completed")}>
            {completed.length ? completed.map(row) : (
              <Text color="muted" style={{ paddingVertical: 8 }}>Finished goals move here. Every milestone gets you closer!</Text>
            )}
          </Section>
        </>
      )}
    </Screen>
  );
}

function FirstRun() {
  const t = useTheme();
  return (
    <Animated.View entering={FadeInDown.duration(500)} style={{ gap: 16 }}>
      <LinearGradient colors={t.dark ? ["#1F1F45", t.colors.surface] : ["#ECECFF", t.colors.surface]}
        style={{ borderRadius: 28, padding: 24, gap: 14, alignItems: "center" }}>
        <View style={{ width: 72, height: 72, borderRadius: 24, backgroundColor: t.colors.primary, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="sparkles" size={34} color="#FFFFFF" />
        </View>
        <Text variant="title" align="center">What do you want to build?</Text>
        <Text color="muted" align="center">
          Tell your coach a goal in your own words, like “save for a house” or “run 3 times a week”, and get a plan in seconds.
        </Text>
        <View style={{ width: "100%", gap: 10, marginTop: 6 }}>
          <Button title="Plan with my AI coach" icon="sparkles" size="lg" onPress={() => router.push("/coach")} />
          <Button title="Start from a template" variant="secondary" onPress={() => router.push("/goal/new")} />
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function Skeleton() {
  const t = useTheme();
  return (
    <View style={{ gap: 12 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ height: 112, borderRadius: 24, backgroundColor: t.colors.surfaceAlt, opacity: 1 - i * 0.25 }} />
      ))}
    </View>
  );
}

function Section({ title, count, open, onToggle, children }:
  { title: string; count: number; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <PressableScale onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${count} goals, ${open ? "expanded" : "collapsed"}`}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
        <Text variant="headline">{title}</Text>
        <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, backgroundColor: t.colors.surfaceAlt,
          alignItems: "center", justifyContent: "center" }}>
          <Text variant="micro" color="muted">{count}</Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: t.colors.surfaceAlt, alignItems: "center", justifyContent: "center",
          transform: [{ rotate: open ? "0deg" : "-90deg" }] }}>
          <Ionicons name="chevron-down" size={16} color={t.colors.textMuted} />
        </View>
      </PressableScale>
      {open && <Animated.View entering={FadeInDown.duration(220)} style={{ gap: 12 }}>{children}</Animated.View>}
    </View>
  );
}
