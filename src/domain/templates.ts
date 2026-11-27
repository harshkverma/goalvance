import type { GoalInput } from "../types/models";

export type GoalTemplate = GoalInput & { key: string; subtitle: string; quickAmounts: number[] };

/** Starting points for manual goal creation; every field stays editable. */
export const GOAL_TEMPLATES: GoalTemplate[] = [
  { key: "gym", title: "Go to the gym", subtitle: "3 sessions a week", emoji: "🏋️", color: "#5B5BF7",
    category: "fitness", kind: "habit", unit: "sessions", period: "weekly", period_target: 3, quickAmounts: [1] },
  { key: "meditate", title: "Meditate", subtitle: "10 minutes a day", emoji: "🧘", color: "#14B8A6",
    category: "mindfulness", kind: "habit", unit: "minutes", period: "daily", period_target: 10, quickAmounts: [5, 10, 20] },
  { key: "steps", title: "Walk 10k steps", subtitle: "Every day", emoji: "👟", color: "#22C55E",
    category: "health", kind: "habit", unit: "steps", period: "daily", period_target: 10000, quickAmounts: [2000, 5000, 10000] },
  { key: "run", title: "Run", subtitle: "20 km a week", emoji: "🏃", color: "#F97316",
    category: "fitness", kind: "habit", unit: "km", period: "weekly", period_target: 20, quickAmounts: [3, 5, 10] },
  { key: "code", title: "Code on my project", subtitle: "1 hour a day", emoji: "💻", color: "#0EA5E9",
    category: "work", kind: "habit", unit: "minutes", period: "daily", period_target: 60, quickAmounts: [30, 60, 120] },
  { key: "homework", title: "Do homework", subtitle: "Every weekday", emoji: "📚", color: "#A855F7",
    category: "learning", kind: "habit", unit: "sessions", period: "weekly", period_target: 5, quickAmounts: [1] },
  { key: "learn", title: "Learn a language", subtitle: "15 minutes a day", emoji: "🗣️", color: "#EC4899",
    category: "learning", kind: "habit", unit: "minutes", period: "daily", period_target: 15, quickAmounts: [10, 15, 30] },
  { key: "read", title: "Read", subtitle: "20 pages a day", emoji: "📖", color: "#EAB308",
    category: "learning", kind: "habit", unit: "pages", period: "daily", period_target: 20, quickAmounts: [10, 20, 50] },
  { key: "save", title: "Save every month", subtitle: "$500 a month", emoji: "💰", color: "#10B981",
    category: "finance", kind: "target", unit: "$", target_value: 6000, period: "monthly", period_target: 500, quickAmounts: [100, 250, 500] },
  { key: "home", title: "Buy a home", subtitle: "Down payment fund", emoji: "🏡", color: "#6366F1",
    category: "finance", kind: "target", unit: "$", target_value: 60000, period: "monthly", period_target: 1500, quickAmounts: [500, 1000, 1500] },
];

export const GOAL_COLORS = ["#5B5BF7", "#0EA5E9", "#14B8A6", "#22C55E", "#EAB308", "#F97316", "#EF4444", "#EC4899", "#A855F7", "#64748B"];

/** Sensible quick-log buttons for any goal. */
export function quickAmountsFor(goal: { unit: string; period_target: number | null; kind: string }): number[] {
  const t = GOAL_TEMPLATES.find((x) => x.unit === goal.unit && x.period_target === goal.period_target);
  if (t) return t.quickAmounts;
  const pt = Number(goal.period_target ?? 0);
  if (!pt || pt <= 1) return [1];
  if (pt <= 5) return [1];
  const nice = (n: number) => {
    const p = Math.pow(10, Math.floor(Math.log10(n)));
    return Math.max(1, Math.round(n / p) * p);
  };
  return Array.from(new Set([nice(pt / 4), nice(pt / 2), nice(pt)]));
}
