import type { CheckIn, Goal } from "../types/models";
import { addDays, daysBetween } from "./dates";
import { currentValue, formatAmount, periodTotal } from "./progress";

type Log = Pick<CheckIn, "goal_id" | "local_date" | "amount">;
export type Priority = { goal: Goal; detail: string; action?: string; score: number };

/** A free, deterministic briefing. Suggested plan actions are not completed tasks. */
export function buildBriefing(goals: Goal[], logs: Log[], today: string) {
  const priorities: Priority[] = [];
  let habits = 0, met = 0;
  for (const goal of goals) {
    if (goal.status !== "active") continue;
    const entries = logs.filter(l => l.goal_id === goal.id);
    const action = Array.isArray(goal.plan?.actions) ? goal.plan.actions.find(a => typeof a === "string" && a.trim()) : undefined;
    if (goal.kind === "habit" && goal.period && Number(goal.period_target) > 0) {
      habits++;
      const left = Math.max(0, Number(goal.period_target) - periodTotal(entries, goal.period, today));
      if (!left) { met++; continue; }
      const period = { daily: "today", weekly: "this week", monthly: "this month" }[goal.period];
      priorities.push({ goal, detail: `${formatAmount(left, goal.unit)} remaining ${period}`, action, score: goal.period === "daily" ? 20 : 10 });
    } else if (goal.kind === "target") {
      const left = Math.max(0, Number(goal.target_value) - currentValue(goal));
      if (!left) continue;
      const days = goal.deadline ? daysBetween(today, goal.deadline) : null;
      const loggedToday = entries.some(l => l.local_date === today);
      const detail = days !== null && days < 0 ? "Review your timeline when ready" : `${formatAmount(left, goal.unit)} remaining`;
      priorities.push({ goal, detail, action, score: (days !== null && days >= 0 && days <= 7 ? 30 : 5) - (loggedToday ? 10 : 0) });
    }
  }
  priorities.sort((a, b) => b.score - a.score || (a.goal.deadline ?? "9999").localeCompare(b.goal.deadline ?? "9999") || a.goal.id.localeCompare(b.goal.id));
  const week = (start: number, end: number) => new Set(logs.filter(l => l.local_date >= addDays(today, start) && l.local_date <= addDays(today, end) && Number(l.amount) > 0).map(l => l.local_date)).size;
  return { priorities: priorities.slice(0, 3), remaining: priorities.length, habits, met, activeDays: week(-6, 0), previousDays: week(-13, -7) };
}
