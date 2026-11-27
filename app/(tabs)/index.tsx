// Goals: overview (today ring, streak, 7-day activity) + collapsible In Progress / Completed sections.
import { useMemo } from "react";
import { RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { groupByGoal, useAllMilestones } from "@/api/milestones";
import { usePrefs } from "@/stores/prefs";
import { useTheme } from "@/theme/ThemeProvider";
import { useGoals, useLogCheckIn, useRecentCheckIns } from "@/api/goals";
import { useProfile } from "@/api/account";
import { usePlan } from "@/api/plan";
import { localDateString } from "@/domain/dates";
import { periodTotal } from "@/domain/progress";
import { weekActivity } from "@/domain/insights";
import { quickAmountsFor } from "@/domain/templates";
import { GoalRow } from "@/components/GoalRow";
import { ProgressRing, shade } from "@/components/progress";
import { Button, IconButton, PressableScale, Screen, Text } from "@/components/ui";
import type { Goal } from "@/types/models";

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

export default function Goals() {
  const t = useTheme();
  const today = localDateString();
  const goals = useGoals();
  const recent = useRecentCheckIns();
  const { data: profile, refetch: refetchProfile } = useProfile();
  const { refetch: refetchPlan } = usePlan();
  const log = useLogCheckIn();
  const { data: allMilestones = [] } = useAllMilestones();
  const byGoal = useMemo(() => groupByGoal(allMilestones), [allMilestones]);
  const collapsed = usePrefs((s) => s.collapsed);
  const toggle = usePrefs((s) => s.toggleSection);

  const all = goals.data ?? [];
  const logs = recent.data ?? [];

  const { inProgress, completed, doneToday, dueToday, week } = useMemo(() => {
    const inProgress = all.filter((g) => g.status === "active" || g.status === "paused")
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "active" ? -1 : 1));
    const completed = all.filter((g) => g.status === "completed")
      .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
    const due = inProgress.filter((g) => g.kind === "habit" && g.status === "active");
    const done = due.filter((g) =>
      periodTotal(logs.filter((c) => c.goal_id === g.id), g.period!, today) >= Number(g.period_target));
    const week = weekActivity(inProgress.filter((g) => g.status === "active").map((g) => g.id), logs, today);
    return { inProgress, completed, doneToday: done.length, dueToday: due.length, week };
  }, [all, logs, today]);

  const quickLog = (goal: Goal) => {
    const amounts = quickAmountsFor(goal);
    const done = periodTotal(logs.filter((c) => c.goal_id === goal.id), goal.period!, today);
    if (amounts.length === 1 && done < Number(goal.period_target)) log.mutate({ goal, amount: amounts[0]! });
    else router.push(`/log/${goal.id}`);
  };

  const newGoal = () => router.push("/goal/new");

  const refreshing = goals.isRefetching || recent.isRefetching;
  const onRefresh = () => { goals.refetch(); recent.refetch(); refetchProfile(); refetchPlan(); };
  const row = (g: Goal, i: number) => (
    <Animated.View key={g.id} entering={FadeInDown.delay(Math.min(i, 8) * 50)} exiting={FadeOut.duration(150)} layout={LinearTransition.springify().damping(18)}>
      <GoalRow goal={g} milestones={byGoal.get(g.id) ?? []} recent={logs} today={today} onQuickLog={quickLog} />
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
          <Text variant="title">{firstName ? `Hi, ${firstName}` : "Your goals"}</Text>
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

      {/* Overview */}
      {hasAny && (
        <Animated.View entering={FadeInDown.duration(450)}>
          <LinearGradient
            colors={t.dark ? [shade(t.colors.primary, 0.45), shade(t.colors.primary, 0.65)] : [t.colors.primary, shade(t.colors.primary, 0.3)]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={{ borderRadius: 28, padding: 20, gap: 18 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <ProgressRing value={dueToday ? doneToday / dueToday : 0} size={78} stroke={8} color="#FFFFFF">
                <Text variant="headline" color="white">{doneToday}/{dueToday}</Text>
              </ProgressRing>
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="micro" color="rgba(255,255,255,0.7)">TODAY</Text>
                <Text variant="headline" color="white">
                  {dueToday === 0 ? "No habits due" : doneToday === dueToday ? "All habits done 🎉" : `${dueToday - doneToday} habit${dueToday - doneToday === 1 ? "" : "s"} to go`}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Ionicons name="flame" size={16} color="#FFC56B" />
                  <Text variant="caption" color="white">
                    {profile?.activity_streak ?? 0}-day streak · best {profile?.best_activity_streak ?? 0}
                  </Text>
                </View>
              </View>
            </View>
            <View>
              <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: 64 }}>
                {week.map((d) => {
                  const isToday = d.date === today;
                  return (
                    <View key={d.date} style={{ flex: 1, alignItems: "center" }}
                      accessibilityLabel={`${d.date}: ${Math.round(d.value * 100)}% of goals active`}>
                      <View style={{ width: 22, height: 56, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.16)", justifyContent: "flex-end", overflow: "hidden" }}>
                        <View style={{ height: `${Math.max(d.value * 100, d.value ? 14 : 0)}%`, borderRadius: 11,
                          backgroundColor: isToday ? "#FFFFFF" : "rgba(255,255,255,0.65)" }} />
                      </View>
                    </View>
                  );
                })}
              </View>
              <View style={{ flexDirection: "row", marginTop: 6 }}>
                {week.map((d) => (
                  <Text key={d.date} variant="micro" align="center" style={{ flex: 1 }}
                    color={d.date === today ? "#FFFFFF" : "rgba(255,255,255,0.6)"}>{WEEKDAY[d.weekday]}</Text>
                ))}
              </View>
            </View>
          </LinearGradient>
        </Animated.View>
      )}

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
