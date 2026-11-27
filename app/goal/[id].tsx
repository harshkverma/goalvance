import { useMemo } from "react";
import { ActionSheetIOS, Alert, Platform, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { useCheckIns, useDeleteCheckIn, useDeleteGoal, useGoal, useLogCheckIn, useUpdateGoal } from "@/api/goals";
import { useBadgeDefinitions } from "@/api/account";
import { localDateString, periodNoun, plural } from "@/domain/dates";
import {
  currentValue, dailyTotals, formatAmount, humanizeUntil, nextStreakBadge, periodProgress, periodTotal, projectTarget, targetProgress,
} from "@/domain/progress";
import { quickAmountsFor } from "@/domain/templates";
import { bestWeekday, completionRate, periodSeries, shieldOpportunity } from "@/domain/insights";
import { useApplyShield, useIsPlus, usePlan, useShields } from "@/api/plan";
import { toast } from "@/stores/toast";
import { BlurView } from "expo-blur";
import { describeGoal, fmtDate } from "@/domain/whatwhen";
import { GoalIcon } from "@/components/GoalIcon";
import { useGoalMilestones } from "@/api/milestones";
import { currentMilestone, dueLabel, milestoneProgress, milestoneRemaining, milestoneTarget, sortMilestones } from "@/domain/milestones";
import type { Milestone } from "@/types/models";
import { BadgeMedal } from "@/components/BadgeMedal";
import { ProgressBar, ProgressRing } from "@/components/progress";
import { Button, Card, IconButton, PressableScale, Screen, SectionHeader, Text } from "@/components/ui";
import type { CheckIn, Goal } from "@/types/models";

export default function GoalDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: goal } = useGoal(id);
  const { data: checkIns = [] } = useCheckIns(id);
  const { data: defs = [] } = useBadgeDefinitions();
  const log = useLogCheckIn();
  const update = useUpdateGoal(id);
  const del = useDeleteGoal();
  const delCheckIn = useDeleteCheckIn(id);
  const { data: shields = [] } = useShields(id);
  const { data: milestones } = useGoalMilestones(id);
  const today = localDateString();

  if (!goal) return <Screen><Text color="muted">Loading…</Text></Screen>;
  const color = goal.color ?? t.colors.primary;

  const openMenu = () => {
    const paused = goal.status === "paused";
    const completed = goal.status === "completed";
    const opts = ["Edit goal", completed ? "Reopen goal" : "Mark as achieved", paused ? "Resume" : "Pause", "Archive", "Delete", "Cancel"];
    const act = (i: number) => {
      if (i === 0) router.push({ pathname: "/goal/new", params: { id: goal.id } });
      if (i === 1) update.mutate({ status: completed ? "active" : "completed" }, {
        onSuccess: () => { if (!completed) router.push({ pathname: "/share", params: { type: "completed", goalId: goal.id } }); },
      });
      if (i === 2) update.mutate({ status: paused ? "active" : "paused" });
      if (i === 3) update.mutate({ status: "archived" }, { onSuccess: () => router.back() });
      if (i === 4) Alert.alert("Delete goal?", "This removes the goal and all its history. Earned badges are kept.", [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => del.mutate(goal.id, { onSuccess: () => router.back() }) },
      ]);
    };
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions({ options: opts, destructiveButtonIndex: 4, cancelButtonIndex: 5 }, act);
    } else {
      Alert.alert(goal.title, undefined, [
        ...opts.slice(1, 5).map((text, i) => ({ text, onPress: () => act(i + 1), style: i === 3 ? "destructive" as const : "default" as const })),
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  return (
    <>
      <Stack.Screen options={{
        title: "",
        headerRight: () => (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <IconButton icon="pencil" label="Edit goal" onPress={() => router.push({ pathname: "/goal/new", params: { id: goal.id } })} size={36} />
            <IconButton icon="ellipsis-horizontal" label="More options" onPress={openMenu} size={36} />
          </View>
        ),
      }} />
      <Screen edges={[]} contentStyle={{ paddingTop: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <PressableScale onPress={() => router.push({ pathname: "/goal/new", params: { id: goal.id } })} accessibilityLabel="Edit icon">
            <GoalIcon goal={goal} size={64} />
          </PressableScale>
          <View style={{ flex: 1 }}>
            <Text variant="title">{goal.title}</Text>
            <Text variant="caption" color="muted" style={{ textTransform: "capitalize" }}>
              {goal.category}{goal.status !== "active" ? ` · ${goal.status}` : ""}{goal.created_by_ai ? " · planned with Coach" : ""}
            </Text>
          </View>
        </View>

        {goal.status === "completed" && (
          <PressableScale onPress={() => router.push({ pathname: "/share", params: { type: "completed", goalId: goal.id } })}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: 22, backgroundColor: t.colors.successSoft }}>
            <Ionicons name="trophy" size={24} color={t.colors.success} />
            <View style={{ flex: 1 }}>
              <Text variant="headline">Achieved{goal.completed_at ? ` on ${fmtDate(goal.completed_at.slice(0, 10))}` : ""} 🎉</Text>
              <Text variant="caption" color="muted">Share your win with friends</Text>
            </View>
            <Ionicons name="share-outline" size={20} color={t.colors.success} />
          </PressableScale>
        )}

        <WhatWhenCard goal={goal} checkIns={checkIns} today={today} />

        <MilestoneRoadmap goal={goal} milestones={milestones} today={today} />

        {goal.kind === "target" ? <TargetHero goal={goal} checkIns={checkIns} today={today} color={color} />
          : <HabitHero goal={goal} checkIns={checkIns} today={today} color={color} />}

        <ShieldCard goal={goal} checkIns={checkIns} shielded={shields.map((x) => x.period_ix)} today={today} />

        {goal.period && (
          <StreakCard goal={goal} next={nextStreakBadge(defs, goal.period, goal.current_streak)} />
        )}

        {goal.status !== "completed" && goal.status !== "archived" && (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Log progress" />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {quickAmountsFor(goal).map((a) => (
                <PressableScale key={a} onPress={() => log.mutate({ goal, amount: a })}
                  accessibilityLabel={`Log ${formatAmount(a, goal.unit)}`}
                  style={{ flex: 1, height: 52, borderRadius: 18, backgroundColor: color + "1F", alignItems: "center", justifyContent: "center" }}>
                  <Text variant="bodyStrong" color={color}>+{formatAmount(a, goal.unit)}</Text>
                </PressableScale>
              ))}
              <PressableScale onPress={() => router.push(`/log/${goal.id}`)} accessibilityLabel="Log a custom amount"
                style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: t.colors.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="create-outline" size={20} color={t.colors.text} />
              </PressableScale>
            </View>
          </View>
        )}

        <History goal={goal} checkIns={checkIns} today={today} color={color}
          onDelete={(c) => Alert.alert("Remove this entry?", `${formatAmount(Number(c.amount), goal.unit)} on ${c.local_date}`, [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => delCheckIn.mutate(c.id) },
          ])} />

        <Insights goal={goal} checkIns={checkIns} today={today} color={color} />

        <PlanSection goal={goal} />

        {goal.status === "paused" && <Button title="Resume goal" onPress={() => update.mutate({ status: "active" })} />}
      </Screen>
    </>
  );
}

function HabitHero({ goal, checkIns, today, color }: { goal: Goal; checkIns: CheckIn[]; today: string; color: string }) {
  const pct = periodProgress(goal, checkIns, today);
  const done = periodTotal(checkIns, goal.period!, today);
  const per = { daily: "today", weekly: "this week", monthly: "this month" }[goal.period!];
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: 20 }}>
      <ProgressRing value={pct} size={112} stroke={12} color={color}>
        <Text variant="number">{Math.round(pct * 100)}%</Text>
      </ProgressRing>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="caption" color="muted">{per.toUpperCase()}</Text>
        <Text variant="headline">{formatAmount(done, goal.unit)}</Text>
        <Text color="muted">of {formatAmount(Number(goal.period_target), goal.unit)}</Text>
        {pct >= 1 && <Text variant="caption" color="success">Done {per} ✓</Text>}
      </View>
    </Card>
  );
}

function TargetHero({ goal, checkIns, today, color }: { goal: Goal; checkIns: CheckIn[]; today: string; color: string }) {
  const t = useTheme();
  const pct = targetProgress(goal);
  const p = projectTarget(goal, checkIns, today);
  const perMonth = (n: number) => formatAmount(Math.round(n * 30.44), goal.unit);
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <View>
          <Text variant="caption" color="muted">{goal.category === "finance" ? "SAVED SO FAR" : "PROGRESS"}</Text>
          <Text variant="display">{formatAmount(currentValue(goal), goal.unit)}</Text>
        </View>
        <Text variant="headline" color={color}>{Math.round(pct * 100)}%</Text>
      </View>
      <ProgressBar value={pct} color={color} height={14} />
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text variant="caption" color="muted">Goal {formatAmount(Number(goal.target_value), goal.unit)}</Text>
        <Text variant="caption" color="muted">{formatAmount(p.remaining, goal.unit)} to go</Text>
      </View>
      <View style={{ height: 1, backgroundColor: t.colors.border }} />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Fact icon="time-outline" label="Estimated"
          value={goal.status === "completed" ? "Reached 🎉" : p.eta ? humanizeUntil(today, p.eta) : "—"}
          sub={p.eta && goal.status !== "completed" ? new Date(p.eta).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "Log to estimate"} />
        <Fact icon="trending-up-outline" label="Your pace" value={`${perMonth(p.dailyPace)}/mo`}
          sub={p.requiredDailyPace != null && Number.isFinite(p.requiredDailyPace) ? `Need ${perMonth(p.requiredDailyPace)}/mo` : goal.deadline ? "Deadline passed" : "No deadline"}
          warn={p.onTrack === false} />
      </View>
    </Card>
  );
}

function Fact({ icon, label, value, sub, warn }: { icon: any; label: string; value: string; sub?: string; warn?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Ionicons name={icon} size={14} color={warn ? t.colors.flame : t.colors.textMuted} />
        <Text variant="caption" color={warn ? "flame" : "muted"}>{label}</Text>
      </View>
      <Text variant="headline">{value}</Text>
      {sub && <Text variant="caption" color={warn ? "flame" : "subtle"}>{sub}</Text>}
    </View>
  );
}

function StreakCard({ goal, next }: { goal: Goal; next: ReturnType<typeof nextStreakBadge> }) {
  const t = useTheme();
  const noun = periodNoun[goal.period!][0];
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.colors.flameSoft, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="flame" size={24} color={t.colors.flame} />
          </View>
          <View>
            <Text variant="headline">{plural(goal.current_streak, goal.period!)}</Text>
            <Text variant="caption" color="muted">Current streak</Text>
          </View>
        </View>
        <View style={{ alignItems: "flex-end", justifyContent: "center" }}>
          <Text variant="headline">{goal.best_streak}</Text>
          <Text variant="caption" color="muted">Best</Text>
        </View>
        {goal.current_streak > 0 && (
          <IconButton icon="share-social" label="Share streak" size={40}
            onPress={() => router.push({ pathname: "/share", params: { type: "streak", goalId: goal.id } })} />
        )}
      </View>
      {next && (
        <PressableScale onPress={() => router.push({ pathname: "/badge/[code]", params: { code: next.badge.code } })}
          style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <BadgeMedal tier={next.badge.tier} icon={next.badge.icon} size={40} locked />
          <View style={{ flex: 1, gap: 6 }}>
            <Text variant="caption" color="muted">{next.remaining} more {next.remaining === 1 ? noun : `${noun}s`} to <Text variant="caption">{next.badge.name}</Text></Text>
            <ProgressBar value={next.progress} height={6} color={t.colors.flame} />
          </View>
        </PressableScale>
      )}
    </Card>
  );
}

function History({ goal, checkIns, today, color, onDelete }:
  { goal: Goal; checkIns: CheckIn[]; today: string; color: string; onDelete: (c: CheckIn) => void }) {
  const t = useTheme();
  const days = useMemo(() => dailyTotals(checkIns, today, 35), [checkIns, today]);
  const dailyTarget = goal.period === "daily" ? Number(goal.period_target) : 0;
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader title="Last 5 weeks" />
      <Card style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "space-between" }}>
          {days.map((d) => {
            const intensity = d.total <= 0 ? 0 : dailyTarget ? Math.min(1, d.total / dailyTarget) : 1;
            return (
              <View key={d.date} accessibilityLabel={`${d.date}: ${formatAmount(d.total, goal.unit)}`}
                style={{ width: "12%", aspectRatio: 1, borderRadius: 8,
                  backgroundColor: intensity ? color : t.colors.surfaceAlt, opacity: intensity ? 0.35 + intensity * 0.65 : 1,
                  borderWidth: d.date === today ? 2 : 0, borderColor: t.colors.text }} />
            );
          })}
        </View>
      </Card>
      {checkIns.slice(0, 12).map((c) => (
        <PressableScale key={c.id} onLongPress={() => onDelete(c)} haptic={false}
          accessibilityHint="Long press to remove"
          style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 4, gap: 12 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{Number(c.amount) > 0 ? "+" : ""}{formatAmount(Number(c.amount), goal.unit)}</Text>
            {c.note && <Text variant="caption" color="muted" numberOfLines={2}>{c.note}</Text>}
          </View>
          <Text variant="caption" color="muted">
            {c.local_date === today ? "Today" : new Date(c.local_date + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </Text>
        </PressableScale>
      ))}
      {checkIns.length === 0 && <Text color="muted" align="center">No entries yet. Log your first one above!</Text>}
    </View>
  );
}

function PlanSection({ goal }: { goal: Goal }) {
  const t = useTheme();
  const plan = goal.plan ?? {};
  if (!plan.summary && !plan.actions?.length && !plan.tips?.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader title="Coach's plan" />
      <Card style={{ gap: 14 }}>
        {plan.summary && <Text>{plan.summary}</Text>}
        {!!plan.actions?.length && (
          <View style={{ gap: 6 }}>
            <Text variant="micro" color="muted">THIS WEEK</Text>
            {plan.actions.map((a, i) => <Text key={i}>• {a}</Text>)}
          </View>
        )}
        {!!plan.tips?.length && (
          <View style={{ backgroundColor: t.colors.primarySoft, borderRadius: 14, padding: 12, gap: 4 }}>
            {plan.tips.map((tip, i) => <Text key={i} variant="caption" color="primary">💡 {tip}</Text>)}
          </View>
        )}
      </Card>
    </View>
  );
}

function ShieldCard({ goal, checkIns, shielded, today }: { goal: Goal; checkIns: CheckIn[]; shielded: number[]; today: string }) {
  const t = useTheme();
  const isPlus = useIsPlus();
  const { data: plan } = usePlan();
  const apply = useApplyShield(goal.id);
  const opp = shieldOpportunity(goal, checkIns, shielded, today);
  if (!opp) return null;
  const noun = periodNoun[goal.period!];
  const left = plan?.shields_left ?? 0;

  const onPress = () => {
    if (!isPlus) return router.push({ pathname: "/subscription", params: { reason: "shield" } });
    apply.mutate(undefined, {
      onSuccess: () => toast({ message: `Streak saved: ${plural(opp.restoredStreak, goal.period!)}`, icon: "shield-checkmark", tone: "success" }),
      onError: (e) => toast({
        message: e.message.includes("no_shields_left") ? "No shields left this month" : "Couldn't use a shield. Try again.",
        icon: "alert-circle", tone: "error",
      }),
    });
  };

  return (
    <View style={{ borderRadius: 24, padding: 16, gap: 12, backgroundColor: t.colors.flameSoft, borderWidth: 1, borderColor: t.colors.flame + "55" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.colors.flame, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="shield-checkmark" size={22} color="#FFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="headline">You missed last {noun[0]}</Text>
          <Text variant="caption" color="muted">
            A Streak Shield restores your {plural(opp.restoredStreak, goal.period!)} streak.
          </Text>
        </View>
      </View>
      <Button
        title={isPlus ? (left > 0 ? `Use a shield (${left} left)` : "No shields left this month") : "Save my streak with Plus"}
        icon={isPlus ? "shield-checkmark" : "diamond"} onPress={onPress} loading={apply.isPending}
        disabled={isPlus && left <= 0} />
    </View>
  );
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Insights({ goal, checkIns, today, color }: { goal: Goal; checkIns: CheckIn[]; today: string; color: string }) {
  const t = useTheme();
  const isPlus = useIsPlus();
  const period = goal.period ?? (goal.kind === "target" ? "monthly" : "weekly");
  const series = periodSeries(goal, checkIns, today, 12, period);
  const max = Math.max(1, ...series.map((x) => x.total), Number(goal.period_target ?? 0));
  const rate = completionRate(goal, checkIns, today, 12);
  const best = bestWeekday(checkIns);
  const label = period === "daily" ? "Last 12 days" : period === "weekly" ? "Last 12 weeks" : "Last 12 months";
  if (checkIns.length < 2) return null;

  const body = (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 96, gap: 4 }}>
        {series.map((x, i) => {
          const met = goal.period_target ? x.total >= Number(goal.period_target) : x.total > 0;
          return (
            <View key={x.ix} style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}>
              <View style={{ height: `${Math.max(4, (x.total / max) * 100)}%`, borderRadius: 6,
                backgroundColor: x.total ? color : t.colors.track, opacity: x.total ? (met ? 1 : 0.45) : 1,
                borderWidth: i === series.length - 1 ? 1.5 : 0, borderColor: t.colors.text }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {rate !== null && <Fact icon="checkmark-done-outline" label="Completion" value={`${Math.round(rate * 100)}%`} sub={`of ${label.toLowerCase().replace("last ", "")}`} />}
        {best !== null && <Fact icon="calendar-outline" label="Best day" value={DAY_NAMES[best]!} sub="most check-ins" />}
      </View>
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      <SectionHeader title={`Insights · ${label}`} />
      <Card style={{ overflow: "hidden" }}>
        {body}
        {!isPlus && (
          <PressableScale onPress={() => router.push({ pathname: "/subscription", params: { reason: "insights" } })}
            style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Unlock insights with Goalvance Plus">
            <BlurView intensity={28} tint={t.dark ? "dark" : "light"} style={{ position: "absolute", inset: 0 }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, height: 42, borderRadius: 21, backgroundColor: t.colors.primary }}>
              <Ionicons name="lock-closed" size={15} color="#FFF" />
              <Text variant="bodyStrong" color="white">Unlock insights with Plus</Text>
            </View>
          </PressableScale>
        )}
      </Card>
    </View>
  );
}

function WhatWhenCard({ goal, checkIns, today }: { goal: Goal; checkIns: CheckIn[]; today: string }) {
  const t = useTheme();
  const w = describeGoal(goal, checkIns, today);
  const toneColor = (tone?: string) => tone === "good" ? t.colors.success : tone === "warn" ? t.colors.flame : t.colors.text;
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="micro" color="muted">WHAT</Text>
          <Text variant="headline">{w.what}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="micro" color="muted">WHEN</Text>
          <Text variant="headline">{w.when}</Text>
        </View>
      </View>
      {w.timeProgress !== null && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text variant="caption" color="muted">Time elapsed</Text>
            <Text variant="caption" color="muted">{Math.round(w.timeProgress * 100)}%</Text>
          </View>
          <ProgressBar value={w.timeProgress} height={6} color={t.colors.textSubtle} />
        </View>
      )}
      {w.status && (
        <View style={{ alignSelf: "flex-start", paddingHorizontal: 10, height: 28, borderRadius: 14, justifyContent: "center",
          backgroundColor: w.status.tone === "good" ? t.colors.successSoft : t.colors.flameSoft }}>
          <Text variant="caption" color={w.status.tone === "good" ? "success" : "flame"}>{w.status.label}</Text>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {w.metrics.map((m) => (
          <View key={m.label} style={{ flex: 1, padding: 12, borderRadius: 16, backgroundColor: t.colors.surfaceAlt, gap: 2 }}>
            <Text variant="caption" color="muted" numberOfLines={1}>{m.label}</Text>
            <Text variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit color={toneColor(m.tone)}>{m.value}</Text>
          </View>
        ))}
      </View>
      {goal.description ? <Text variant="caption" color="muted">“{goal.description}”</Text> : null}
    </Card>
  );
}

function MilestoneRoadmap({ goal, milestones, today }: { goal: Goal; milestones: Milestone[]; today: string }) {
  const t = useTheme();
  const sorted = sortMilestones(milestones);
  const cur = currentMilestone(sorted);
  const reached = sorted.filter((m) => m.reached_at).length;
  const planWithAI = () => router.push({ pathname: "/coach", params: {
    prompt: `Help me set milestones with rewards for my goal "${goal.title}".` } });

  if (!sorted.length) {
    return (
      <Card style={{ gap: 12, alignItems: "center" }}>
        <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: t.colors.flameSoft, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="flag" size={24} color={t.colors.flame} />
        </View>
        <Text variant="headline" align="center">Break it into milestones</Text>
        <Text color="muted" align="center">Small steps with a reward for each one. Your coach can plan them for you in seconds.</Text>
        <View style={{ flexDirection: "row", gap: 10, alignSelf: "stretch" }}>
          <Button title="Plan with AI" icon="sparkles" style={{ flex: 1 }} onPress={planWithAI} />
          <Button title="Add myself" variant="secondary" style={{ flex: 1 }}
            onPress={() => router.push({ pathname: "/goal/new", params: { id: goal.id, focus: "milestones" } })} />
        </View>
      </Card>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text variant="headline" style={{ flex: 1 }}>Milestones · {reached}/{sorted.length}</Text>
        <Text variant="caption" color="primary" onPress={() => router.push({ pathname: "/goal/new", params: { id: goal.id, focus: "milestones" } })}>Edit</Text>
      </View>
      <Card style={{ gap: 0, paddingVertical: 8 }}>
        {sorted.map((m, i) => {
          const isCur = cur?.milestone.id === m.id;
          const done = !!m.reached_at;
          const due = dueLabel(m.due_date, today);
          const last = i === sorted.length - 1;
          return (
            <View key={m.id} style={{ flexDirection: "row", gap: 12 }}>
              {/* rail */}
              <View style={{ alignItems: "center", width: 28 }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 10,
                  backgroundColor: done ? t.colors.success : isCur ? t.colors.flame : t.colors.surfaceAlt,
                  borderWidth: isCur ? 3 : 0, borderColor: t.colors.flameSoft }}>
                  {done ? <Ionicons name="checkmark" size={16} color="#FFF" />
                    : last ? <Ionicons name="trophy" size={13} color={isCur ? "#FFF" : t.colors.textSubtle} />
                    : <Text variant="micro" color={isCur ? "white" : "subtle"}>{i + 1}</Text>}
                </View>
                {!last && <View style={{ flex: 1, width: 2, marginVertical: 2, backgroundColor: done ? t.colors.success : t.colors.border }} />}
              </View>
              {/* body */}
              <View style={{ flex: 1, paddingVertical: 10, gap: 4, opacity: !done && !isCur ? 0.7 : 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{m.title}</Text>
                  {done && m.reached_at && <Text variant="caption" color="success">{fmtDate(m.reached_at.slice(0, 10), false)}</Text>}
                  {!done && due && <Text variant="caption" color={due.overdue ? "flame" : "muted"}>{due.text}</Text>}
                </View>
                <Text variant="caption" color="muted">
                  {milestoneTarget(goal, m)}{m.reward ? `  ·  🎁 ${m.reward}` : ""}{done && m.credits_awarded ? `  ·  +${m.credits_awarded} credit` : ""}
                </Text>
                {isCur && (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    <ProgressBar value={milestoneProgress(goal, m)} height={7} color={t.colors.flame} />
                    <Text variant="caption" color="flame">{milestoneRemaining(goal, m)}</Text>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </Card>
    </View>
  );
}
