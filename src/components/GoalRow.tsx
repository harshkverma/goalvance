// Goal "tab" on the Goals page: identity, current milestone, progress bar, streak, quick log.
import { View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { formatAmount, periodTotal, streakAtRisk, targetProgress } from "@/domain/progress";
import { periodNoun } from "@/domain/dates";
import { describeGoal, fmtDate } from "@/domain/whatwhen";
import { currentMilestone, dueLabel, milestoneProgress, milestoneRemaining } from "@/domain/milestones";
import type { CheckIn, Goal, Milestone } from "@/types/models";
import { PressableScale, Text } from "./ui";
import { ProgressBar, StreakPill } from "./progress";
import { GoalIcon } from "./GoalIcon";

type Props = {
  goal: Goal;
  milestones: Milestone[];
  recent: Pick<CheckIn, "goal_id" | "local_date" | "amount">[];
  today: string;
  onQuickLog: (goal: Goal) => void;
};

const PER = { daily: "today", weekly: "this week", monthly: "this month" } as const;

export function GoalRow({ goal, milestones, recent, today, onQuickLog }: Props) {
  const t = useTheme();
  const color = goal.color ?? t.colors.primary;
  const mine = recent.filter((c) => c.goal_id === goal.id);
  const isHabit = goal.kind === "habit";
  const done = goal.period ? periodTotal(mine, goal.period, today) : 0;
  const paused = goal.status === "paused";
  const completed = goal.status === "completed";
  const unit = goal.period ? periodNoun[goal.period][0] : "day";
  const periodDone = isHabit && !!goal.period_target && done >= Number(goal.period_target);
  const cur = currentMilestone(milestones);
  const ww = describeGoal(goal, mine, today);

  // Main bar: progress toward the current milestone if there is one, otherwise the goal itself.
  let pct: number, left: string, right: string;
  if (completed) {
    pct = 1;
    left = goal.completed_at ? `Achieved ${fmtDate(goal.completed_at.slice(0, 10))}` : "Achieved";
    right = milestones.length ? `${milestones.length}/${milestones.length} milestones` : "100%";
  } else if (cur) {
    pct = milestoneProgress(goal, cur.milestone);
    left = milestoneRemaining(goal, cur.milestone) ?? "";
    const due = dueLabel(cur.milestone.due_date, today);
    right = due ? due.text : `${Math.round(pct * 100)}%`;
  } else if (isHabit) {
    pct = goal.period_target ? Math.min(1, done / Number(goal.period_target)) : 0;
    left = `${formatAmount(done, goal.unit)} / ${formatAmount(Number(goal.period_target), goal.unit)}`;
    right = PER[goal.period!];
  } else {
    pct = targetProgress(goal);
    left = `${formatAmount(Number(goal.start_value) + Number(goal.progress_total), goal.unit)} / ${formatAmount(Number(goal.target_value), goal.unit)}`;
    right = `${Math.round(pct * 100)}%`;
  }
  const overdue = !!cur && !!dueLabel(cur.milestone.due_date, today)?.overdue;

  return (
    <PressableScale
      onPress={() => router.push(`/goal/${goal.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${goal.title}. ${cur ? `Milestone ${cur.index} of ${cur.total}: ${cur.milestone.title}. ` : ""}${left}`}
      style={{
        backgroundColor: t.colors.surface, borderRadius: 24, padding: 16, gap: 12,
        borderWidth: t.dark ? 1 : 0, borderColor: t.colors.border, opacity: paused ? 0.55 : 1, ...t.shadow,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <GoalIcon goal={goal} size={48} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="headline" numberOfLines={1}>{goal.title}</Text>
          <Text variant="caption" color="muted" numberOfLines={1}>
            {paused ? "Paused" : `${ww.what} · ${ww.when}`}
          </Text>
        </View>
        {goal.period && !completed && (
          <StreakPill streak={goal.current_streak} unit={unit} atRisk={streakAtRisk(goal, done, today)} />
        )}
        {completed && <Ionicons name="checkmark-circle" size={26} color={t.colors.success} />}
        {isHabit && !paused && !completed && (
          <PressableScale onPress={() => onQuickLog(goal)} hitSlop={8} accessibilityRole="button"
            accessibilityLabel={periodDone ? `${goal.title} done ${PER[goal.period!]}. Log more` : `Log ${goal.title}`}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
              backgroundColor: periodDone ? color : t.colors.surfaceAlt }}>
            <Ionicons name={periodDone ? "checkmark" : "add"} size={22} color={periodDone ? "#FFFFFF" : t.colors.text} />
          </PressableScale>
        )}
      </View>

      {cur && !completed && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, height: 24, borderRadius: 12,
            backgroundColor: t.colors.flameSoft }}>
            <Ionicons name="flag" size={12} color={t.colors.flame} />
            <Text variant="micro" color="flame">{cur.index}/{cur.total}</Text>
          </View>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{cur.milestone.title}</Text>
          {cur.milestone.reward && <Text variant="caption" color="muted" numberOfLines={1} style={{ maxWidth: 120 }}>🎁 {cur.milestone.reward}</Text>}
        </View>
      )}

      <View style={{ gap: 7 }}>
        <ProgressBar value={pct} color={completed ? t.colors.success : color} height={8} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text variant="caption" style={{ fontVariant: ["tabular-nums"] }}>{left}</Text>
          <Text variant="caption" color={overdue ? "flame" : "muted"}>{right}</Text>
        </View>
      </View>
    </PressableScale>
  );
}
