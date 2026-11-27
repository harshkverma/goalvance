import type { Goal, Milestone, MilestoneMetric } from "../types/models";
import { daysBetween } from "./dates";
import { formatAmount } from "./progress";

type G = Pick<Goal, "start_value" | "progress_total" | "current_streak" | "periods_met" | "unit" | "period">;

/** Current value of the quantity a milestone measures. Mirrors recompute_goal() on the server. */
export function metricValue(goal: G, metric: MilestoneMetric): number {
  if (metric === "streak") return goal.current_streak;
  if (metric === "periods") return goal.periods_met;
  return Number(goal.start_value) + Number(goal.progress_total);
}

export function milestoneProgress(goal: G, m: Pick<Milestone, "metric" | "target_value" | "reached_at">): number {
  if (m.reached_at) return 1;
  return Math.max(0, Math.min(1, metricValue(goal, m.metric) / Number(m.target_value)));
}

/** "$10K saved", "7-day streak", "20 sessions". */
export function milestoneTarget(goal: G, m: Pick<Milestone, "metric" | "target_value">): string {
  const n = Number(m.target_value);
  const noun = goal.period === "weekly" ? "week" : goal.period === "monthly" ? "month" : "day";
  if (m.metric === "streak") return `${n}-${noun} streak`;
  if (m.metric === "periods") return `${n} ${noun}${n === 1 ? "" : "s"} done`;
  return formatAmount(n, goal.unit);
}

/** "3 of 7 days" style remaining description toward the milestone. */
export function milestoneRemaining(goal: G, m: Pick<Milestone, "metric" | "target_value" | "reached_at">): string | null {
  if (m.reached_at) return null;
  const left = Math.max(0, Number(m.target_value) - metricValue(goal, m.metric));
  if (m.metric === "total") return `${formatAmount(left, goal.unit)} to go`;
  const noun = goal.period === "weekly" ? "week" : goal.period === "monthly" ? "month" : "day";
  return `${left} more ${noun}${left === 1 ? "" : "s"}`;
}

export function sortMilestones<T extends Pick<Milestone, "position">>(ms: T[]): T[] {
  return [...ms].sort((a, b) => a.position - b.position);
}

/** The milestone the user is working on now (first unreached), with its 1-based index. */
export function currentMilestone<T extends Pick<Milestone, "position" | "reached_at">>(ms: T[]) {
  const sorted = sortMilestones(ms);
  const i = sorted.findIndex((m) => !m.reached_at);
  return i < 0 ? null : { milestone: sorted[i]!, index: i + 1, total: sorted.length, reached: sorted.filter((m) => m.reached_at).length };
}

export function dueLabel(due: string | null, today: string): { text: string; overdue: boolean } | null {
  if (!due) return null;
  const d = daysBetween(today, due);
  if (d < 0) return { text: `${Math.abs(d)}d overdue`, overdue: true };
  if (d === 0) return { text: "Due today", overdue: false };
  if (d < 14) return { text: `Due in ${d}d`, overdue: false };
  return { text: `Due ${new Date(due + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`, overdue: false };
}
