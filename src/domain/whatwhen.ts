// "What & When": every goal is described by what the user wants and when, and the
// app derives its metrics (left, time left, required pace, status) from those two.
import type { CheckIn, Goal } from "../types/models";
import { daysBetween, parseISODate } from "./dates";
import { formatAmount, humanizeUntil, periodTotal, projectTarget } from "./progress";
import { completionRate } from "./insights";

export type Tone = "default" | "good" | "warn";
export type Metric = { label: string; value: string; tone?: Tone };
export type WhatWhen = {
  what: string;
  when: string;
  metrics: Metric[];
  /** Share of the time window (created -> deadline) already elapsed, if there is a deadline. */
  timeProgress: number | null;
  status: { label: string; tone: Tone } | null;
};

type G = Pick<Goal, "kind" | "unit" | "period" | "period_target" | "target_value" | "start_value" | "progress_total"
  | "deadline" | "created_at" | "reminder_time" | "current_streak" | "status" | "completed_at">;
type Log = Pick<CheckIn, "local_date" | "amount">;

const PER = { daily: "a day", weekly: "a week", monthly: "a month" } as const;
const EVERY = { daily: "Every day", weekly: "Every week", monthly: "Every month" } as const;
const THIS = { daily: "Today", weekly: "This week", monthly: "This month" } as const;

export function fmtDate(iso: string, withYear = true) {
  return parseISODate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: withYear ? "numeric" : undefined, timeZone: "UTC" });
}

export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const ampm = h! >= 12 ? "PM" : "AM";
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function describeGoal(goal: G, logs: Log[], today: string): WhatWhen {
  const created = goal.created_at.slice(0, 10);
  const deadline = goal.deadline;
  const timeProgress = deadline
    ? Math.max(0, Math.min(1, daysBetween(created, today) / Math.max(1, daysBetween(created, deadline))))
    : null;
  const daysLeft = deadline ? daysBetween(today, deadline) : null;
  const timeLeft = daysLeft === null ? null : daysLeft < 0 ? `${Math.abs(daysLeft)} days overdue` : daysLeft === 0 ? "Due today" : humanizeUntil(today, deadline!);
  const completed = goal.status === "completed";

  if (goal.kind === "target") {
    const target = Number(goal.target_value ?? 0);
    const current = Number(goal.start_value) + Number(goal.progress_total);
    const p = projectTarget(goal, logs, today);
    const metrics: Metric[] = [
      { label: "Left", value: completed ? "Done" : formatAmount(p.remaining, goal.unit) },
      { label: "Time left", value: completed ? "—" : timeLeft ?? (p.eta ? `≈ ${humanizeUntil(today, p.eta)}` : "No deadline") },
    ];
    if (!completed && p.requiredDailyPace !== null && Number.isFinite(p.requiredDailyPace) && p.remaining > 0) {
      metrics.push({ label: "Needed", value: paceLabel(p.requiredDailyPace, goal.unit) });
    } else if (!completed && p.dailyPace > 0) {
      metrics.push({ label: "Your pace", value: paceLabel(p.dailyPace, goal.unit) });
    }
    let status: WhatWhen["status"] = null;
    if (completed) status = { label: "Achieved", tone: "good" };
    else if (current >= target) status = { label: "Reached", tone: "good" };
    else if (daysLeft !== null && daysLeft < 0) status = { label: "Overdue", tone: "warn" };
    else if (p.onTrack === true) status = { label: "On track", tone: "good" };
    else if (p.onTrack === false) status = { label: "Behind", tone: "warn" };
    return {
      what: formatAmount(target, goal.unit),
      when: deadline ? `by ${fmtDate(deadline)}` : "No deadline",
      metrics, timeProgress, status,
    };
  }

  // Habit
  const period = goal.period ?? "daily";
  const done = periodTotal(logs, period, today);
  const rate = completionRate(goal, logs, today, 12);
  const metrics: Metric[] = [
    { label: THIS[period], value: `${formatAmount(done, goal.unit)} / ${formatAmount(Number(goal.period_target ?? 0), goal.unit)}`,
      tone: done >= Number(goal.period_target ?? Infinity) ? "good" : "default" },
    { label: "Streak", value: `${goal.current_streak}` },
  ];
  if (rate !== null) metrics.push({ label: "Consistency", value: `${Math.round(rate * 100)}%`, tone: rate >= 0.7 ? "good" : rate < 0.4 ? "warn" : "default" });
  if (timeLeft) metrics.push({ label: "Ends in", value: timeLeft });

  const whenParts: string[] = [EVERY[period]];
  if (goal.reminder_time) whenParts.push(fmtTime(goal.reminder_time.slice(0, 5)));
  if (deadline) whenParts.push(`until ${fmtDate(deadline, false)}`);
  return {
    what: `${formatAmount(Number(goal.period_target ?? 0), goal.unit)} ${PER[period]}`,
    when: whenParts.join(" · "),
    metrics, timeProgress,
    status: completed ? { label: "Achieved", tone: "good" } : null,
  };
}

function paceLabel(perDay: number, unit: string) {
  if (perDay * 7 < 1) return `${formatAmount(round(perDay * 30.44), unit)}/mo`;
  if (perDay < 1) return `${formatAmount(round(perDay * 7), unit)}/wk`;
  if (perDay * 30.44 >= 100) return `${formatAmount(round(perDay * 30.44), unit)}/mo`;
  return `${formatAmount(round(perDay), unit)}/day`;
}
const round = (n: number) => (n >= 100 ? Math.ceil(n / 10) * 10 : Math.ceil(n * 10) / 10);
