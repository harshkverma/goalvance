import type { CheckIn, Goal, Period } from "../types/models";
import { addDays, parseISODate, periodIndex, periodStart } from "./dates";

type Log = Pick<CheckIn, "local_date" | "amount">;

/** Set of period indexes whose total meets the target (plus any shielded periods). */
export function metPeriods(goal: Pick<Goal, "period" | "period_target">, logs: Log[], shielded: number[] = []): Set<number> {
  const out = new Set<number>(shielded);
  if (!goal.period || !goal.period_target) return out;
  const totals = new Map<number, number>();
  for (const c of logs) {
    const ix = periodIndex(c.local_date, goal.period);
    totals.set(ix, (totals.get(ix) ?? 0) + Number(c.amount));
  }
  for (const [ix, t] of totals) if (t >= Number(goal.period_target)) out.add(ix);
  return out;
}

/**
 * A Streak Shield can save a streak when the previous period was missed but the one before it
 * was met. Returns the streak length the user would have after shielding, or null.
 * Mirrors the server rules in use_streak_shield().
 */
export function shieldOpportunity(
  goal: Pick<Goal, "period" | "period_target" | "status">, logs: Log[], shielded: number[], today: string,
): { restoredStreak: number; missedPeriodIx: number } | null {
  if (!goal.period || !goal.period_target || goal.status !== "active") return null;
  const met = metPeriods(goal, logs, shielded);
  const cur = periodIndex(today, goal.period);
  const missed = cur - 1;
  if (met.has(missed) || !met.has(missed - 1)) return null;
  let run = 0;
  for (let ix = missed - 1; met.has(ix); ix--) run++;
  return { restoredStreak: run + 1 + (met.has(cur) ? 1 : 0), missedPeriodIx: missed };
}

/** Totals per period for the last `n` periods (oldest first), for insight bar charts. */
export function periodSeries(goal: Pick<Goal, "period">, logs: Log[], today: string, n: number, fallback: Period = "weekly") {
  const period = goal.period ?? fallback;
  const cur = periodIndex(today, period);
  const totals = new Map<number, number>();
  for (const c of logs) {
    const ix = periodIndex(c.local_date, period);
    totals.set(ix, (totals.get(ix) ?? 0) + Number(c.amount));
  }
  const step = period === "daily" ? 1 : period === "weekly" ? 7 : 31;
  return Array.from({ length: n }, (_, i) => {
    const ix = cur - (n - 1 - i);
    const approxDate = periodStart(addDays(today, -(n - 1 - i) * step), period);
    return { ix, start: approxDate, total: totals.get(ix) ?? 0 };
  });
}

/** Share of the last `n` completed periods (excluding the current one) that met the target. */
export function completionRate(goal: Pick<Goal, "period" | "period_target" | "created_at">, logs: Log[], today: string, n = 12): number | null {
  if (!goal.period || !goal.period_target) return null;
  const met = metPeriods(goal, logs);
  const cur = periodIndex(today, goal.period);
  const first = periodIndex(goal.created_at.slice(0, 10), goal.period);
  const from = Math.max(first, cur - n);
  const count = cur - from;
  if (count <= 0) return null;
  let hit = 0;
  for (let ix = from; ix < cur; ix++) if (met.has(ix)) hit++;
  return hit / count;
}

/** Weekday (0=Sun) with the most logged activity, or null. */
export function bestWeekday(logs: Log[]): number | null {
  if (!logs.length) return null;
  const counts = Array(7).fill(0) as number[];
  for (const c of logs) counts[parseISODate(c.local_date).getUTCDay()]! += 1;
  const max = Math.max(...counts);
  return max ? counts.indexOf(max) : null;
}

/**
 * Last 7 days of activity for the Chart overview: share of active goals that got any progress
 * that day (0..1). Simple, honest, and meaningful for habits and targets alike.
 */
export function weekActivity(goalIds: string[], logs: (Log & { goal_id: string })[], today: string) {
  const ids = new Set(goalIds);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const touched = new Set(logs.filter((c) => c.local_date === date && ids.has(c.goal_id)).map((c) => c.goal_id));
    return { date, weekday: parseISODate(date).getUTCDay(), value: ids.size ? touched.size / ids.size : 0 };
  });
}
