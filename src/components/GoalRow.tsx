import { View, Pressable } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { currentValue, formatAmount, periodTotal, targetProgress } from "@/domain/progress";
import { fmtDate } from "@/domain/whatwhen";
import type { CheckIn, Goal } from "@/types/models";
import { Text } from "./ui";
import { ProgressBar } from "./progress";
import { GoalIcon } from "./GoalIcon";

type Props = { goal: Goal; recent: Pick<CheckIn, "goal_id" | "local_date" | "amount">[]; today: string };
const PER = { daily: "Today", weekly: "This week", monthly: "This month" } as const;

export function GoalRow({ goal, recent, today }: Props) {
  const t = useTheme();
  const color = goal.color ?? t.colors.primary;
  const habit = goal.kind === "habit";
  const completed = goal.status === "completed";
  const active = goal.status === "active";
  const value = habit ? (goal.period ? periodTotal(recent.filter(c => c.goal_id === goal.id), goal.period, today) : 0) : currentValue(goal);
  const target = Number(habit ? goal.period_target : goal.target_value);
  const pct = completed ? 1 : habit ? (target > 0 ? Math.max(0, Math.min(1, value / target)) : 0) : targetProgress(goal);
  const done = habit && pct >= 1;
  const subtitle = completed ? "Achieved" : !active ? "Paused" : habit ? (goal.period ? PER[goal.period] : "Habit") : goal.deadline ? `By ${fmtDate(goal.deadline)}` : "Target goal";
  return (
    <View style={{ backgroundColor: t.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: t.colors.border, padding: 14, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable onPress={() => router.push(`/goal/${goal.id}`)} accessibilityRole="button" accessibilityLabel={`View ${goal.title}`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <GoalIcon goal={goal} size={44} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="bodyStrong" numberOfLines={2}>{goal.title}</Text>
            <Text variant="caption" color="muted">{subtitle}</Text>
          </View>
          {!active && <Ionicons name={completed ? "checkmark-circle" : "chevron-forward"} size={20} color={completed ? t.colors.success : t.colors.textSubtle} />}
        </Pressable>
        {active && <Pressable onPress={() => router.push(`/log/${goal.id}`)} accessibilityRole="button" accessibilityLabel={`Log progress for ${goal.title}`} style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: t.colors.primarySoft, flexDirection: "row", gap: 5, alignItems: "center" }}>
          <Ionicons name={done ? "checkmark" : "add"} size={19} color={t.colors.primary} />
          <Text variant="caption" color="primary">{done ? "Log more" : "Log"}</Text>
        </Pressable>}
      </View>
      <Pressable onPress={() => router.push(`/goal/${goal.id}`)} accessibilityRole="button" accessibilityLabel={`View progress for ${goal.title}`} style={{ gap: 7 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text variant="caption" style={{ flex: 1 }}>{formatAmount(value, goal.unit)} / {formatAmount(target, goal.unit)}</Text>
          <Text variant="caption" color={done || completed ? "success" : "muted"}>{done ? "Done" : `${Math.round(pct * 100)}%`}</Text>
        </View>
        <ProgressBar value={pct} color={completed ? t.colors.success : color} height={6} />
      </Pressable>
    </View>
  );
}
