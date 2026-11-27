import type { BadgeDefinition, CheckIn, Goal, Period } from "../types/models";
import { addDays, daysBetween, parseISODate, periodEnd, periodStart, toISODate } from "./dates";

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Overall progress for target goals: 0..1 */
export function targetProgress(goal: Pick<Goal, "target_value" | "start_value" | "progress_total">): number {
  if (!goal.target_value) return 0;
  return clamp01((Number(goal.start_value) + Number(goal.progress_total)) / Number(goal.target_value));
}

export function currentValue(goal: Pick<Goal, "start_value" | "progress_total">): number {
  return Number(goal.start_value) + Number(goal.progress_total);
}

/** Sum of check-ins within the period containing `today`. */
export function periodTotal(checkIns: Pick<CheckIn, "local_date" | "amount">[], period: Period, today: string): number {
  const start = periodStart(today, period);
  const end = periodEnd(today, period);
  return checkIns.reduce((s, c) => (c.local_date >= start && c.local_date <= end ? s + Number(c.amount) : s), 0);
}

/** Progress toward this period's target: 0..1 */
export function periodProgress(
  goal: Pick<Goal, "period" | "period_target">,
  checkIns: Pick<CheckIn, "local_date" | "amount">[],
  today: string,
): number {
  if (!goal.period || !goal.period_target) return 0;
  return clamp01(periodTotal(checkIns, goal.period, today) / Number(goal.period_target));
}

export type Projection = {
  /** Projected completion date (YYYY-MM-DD) or null if no pace yet. */
  eta: string | null;
  /** Average amount per day over the measured window. */
  dailyPace: number;
  /** Amount per day needed to hit the deadline, if any. */
  requiredDailyPace: number | null;
  onTrack: boolean | null;
  remaining: number;
};

/**
 * Projects when a target goal will be reached.
 * Pace = contributions since the goal started (at least a 14-day window to avoid
 * wild projections on day one). If the user has a cadence (e.g. $1,500/month) and too
 * little history, the planned cadence is used instead.
 */
export function projectTarget(
  goal: Pick<Goal, "target_value" | "start_value" | "progress_total" | "deadline" | "created_at" | "period" | "period_target">,
  checkIns: Pick<CheckIn, "local_date" | "amount">[],
  today: string,
): Projection {
  const target = Number(goal.target_value ?? 0);
  const remaining = Math.max(0, target - currentValue(goal));
  const started = goal.created_at.slice(0, 10);
  const firstLog = checkIns.reduce<string | null>((m, c) => (!m || c.local_date < m ? c.local_date : m), null);
  const from = firstLog && firstLog < started ? firstLog : started;
  const elapsed = Math.max(14, daysBetween(from, today) + 1);
  const contributed = checkIns.reduce((s, c) => s + Number(c.amount), 0);
  let dailyPace = contributed / elapsed;

  const planned = goal.period && goal.period_target
    ? Number(goal.period_target) / ({ daily: 1, weekly: 7, monthly: 30.44 }[goal.period])
    : 0;
  if (daysBetween(from, today) < 14 && planned > 0) dailyPace = Math.max(dailyPace, planned);

  const eta = remaining === 0 ? today : dailyPace > 0 ? addDays(today, Math.ceil(remaining / dailyPace)) : null;

  let requiredDailyPace: number | null = null;
  let onTrack: boolean | null = null;
  if (goal.deadline) {
    const daysLeft = daysBetween(today, goal.deadline);
    requiredDailyPace = daysLeft > 0 ? remaining / daysLeft : remaining > 0 ? Infinity : 0;
    onTrack = remaining === 0 || (eta !== null && eta <= goal.deadline);
  }
  return { eta, dailyPace, requiredDailyPace, onTrack, remaining };
}

/** Human-friendly "in 2 yrs 3 mos" style duration between two ISO dates. */
export function humanizeUntil(today: string, until: string): string {
  const days = daysBetween(today, until);
  if (days <= 0) return "today";
  if (days < 14) return `${days} day${days === 1 ? "" : "s"}`;
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} months`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return rem ? `${years} yrs ${rem} mos` : `${years} years`;
}

/** Next streak badge for a goal's cadence, and how far along the user is. */
export function nextStreakBadge(
  defs: BadgeDefinition[],
  period: Period | null,
  streak: number,
): { badge: BadgeDefinition; remaining: number; progress: number } | null {
  if (!period) return null;
  const ladder = defs.filter((d) => d.period === period && d.threshold).sort((a, b) => a.threshold! - b.threshold!);
  const next = ladder.find((d) => d.threshold! > streak);
  if (!next) return null;
  const prevIdx = ladder.indexOf(next) - 1;
  const prev = prevIdx >= 0 ? ladder[prevIdx]!.threshold! : 0;
  return { badge: next, remaining: next.threshold! - streak, progress: clamp01((streak - prev) / (next.threshold! - prev)) };
}

/** Is the streak at risk (today not done yet, and the streak would break after today)? */
export function streakAtRisk(goal: Pick<Goal, "period" | "period_target" | "current_streak">, periodDone: number, today: string): boolean {
  if (!goal.period || !goal.period_target || goal.current_streak === 0) return false;
  if (periodDone >= Number(goal.period_target)) return false;
  return periodEnd(today, goal.period) === today; // last day of the period
}

/** Daily totals for the last `days` days (oldest first), for history strips/heatmaps. */
export function dailyTotals(checkIns: Pick<CheckIn, "local_date" | "amount">[], today: string, days: number) {
  const map = new Map<string, number>();
  for (const c of checkIns) map.set(c.local_date, (map.get(c.local_date) ?? 0) + Number(c.amount));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    return { date, total: map.get(date) ?? 0, weekday: parseISODate(date).getUTCDay() };
  });
}

export function formatAmount(n: number, unit: string): string {
  const money = ["$", "€", "£", "¥", "₹", "CA$", "A$"].includes(unit);
  const abs = Math.abs(n);
  const num = abs >= 10_000 ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(abs)
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(abs);
  const sign = n < 0 ? "-" : "";
  return money ? `${sign}${unit}${num}` : `${sign}${num} ${unit}`;
}

export { toISODate };
