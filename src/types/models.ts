// Row types mirroring supabase/migrations. Regenerate exhaustive DB types with `npm run db:types`.

export type Period = "daily" | "weekly" | "monthly";
export type GoalKind = "habit" | "target";
export type GoalStatus = "active" | "paused" | "completed" | "archived";
export type Category =
  | "fitness" | "mindfulness" | "health" | "learning" | "work" | "finance" | "creative" | "social" | "other";
export type BadgeTier = "bronze" | "silver" | "gold" | "platinum" | "diamond";

export type GoalPlan = {
  summary?: string;
  milestones?: { title: string; due: string | null; value: number | null }[];
  actions?: string[];
  tips?: string[];
};

export type Goal = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  emoji: string | null;
  /** Photo that replaces the emoji, if set. */
  image_url: string | null;
  color: string | null;
  category: Category;
  kind: GoalKind;
  unit: string;
  period: Period | null;
  period_target: number | null;
  target_value: number | null;
  start_value: number;
  deadline: string | null;
  plan: GoalPlan;
  reminder_time: string | null;
  status: GoalStatus;
  progress_total: number;
  current_streak: number;
  best_streak: number;
  /** Number of periods (days/weeks/months) the habit target was met. */
  periods_met: number;
  /** Weekdays (0=Sun..6=Sat) on which this goal's reminder fires. */
  reminder_days: number[];
  last_check_in: string | null;
  completed_at: string | null;
  created_by_ai: boolean;
  created_at: string;
  updated_at: string;
};

export type GoalInput = Pick<Goal, "title" | "kind" | "unit" | "category"> &
  Partial<Pick<Goal,
    "description" | "emoji" | "image_url" | "color" | "period" | "period_target" | "target_value" |
    "start_value" | "deadline" | "plan" | "reminder_time" | "reminder_days" | "status">>;

export type MilestoneMetric = "total" | "streak" | "periods";
export type Milestone = {
  id: string;
  goal_id: string;
  position: number;
  title: string;
  metric: MilestoneMetric;
  target_value: number;
  due_date: string | null;
  reward: string | null;
  reached_at: string | null;
  credits_awarded: number;
  created_at: string;
};
export type MilestoneInput = Pick<Milestone, "title" | "metric" | "target_value" | "due_date" | "reward">;
export type ReachedMilestone = Milestone & { index: number; total: number };

export type CheckIn = {
  id: string;
  goal_id: string;
  user_id: string;
  local_date: string;
  amount: number;
  note: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  timezone: string;
  free_credits: number;
  bonus_credits: number;
  activity_streak: number;
  best_activity_streak: number;
  onboarded: boolean;
  interests: string[];
  plus_expires_at: string | null;
  plus_will_renew: boolean;
  created_at: string;
};

export type PlanStatus = {
  is_plus: boolean;
  expires_at: string | null;
  lifetime: boolean;
  will_renew: boolean;
  product: string | null;
  period_type: "normal" | "trial" | "intro" | null;
  store: "app_store" | "play_store" | "promotional" | string | null;
  goal_limit: number;
  active_goals: number;
  monthly_credits: number;
  free_monthly_credits: number;
  plus_monthly_credits: number;
  shields_per_month: number;
  shields_left: number;
};

export type StreakShield = { id: string; goal_id: string; period_ix: number; created_at: string };

export type BadgeDefinition = {
  code: string;
  name: string;
  description: string;
  tier: BadgeTier;
  period: Period | null;
  threshold: number | null;
  icon: string;
  sort_order: number;
};

export type UserBadge = {
  id: string;
  user_id: string;
  goal_id: string | null;
  goal_title: string | null;
  badge_code: string;
  earned_at: string;
};

export type EarnedBadge = {
  code: string;
  goal_id: string | null;
  goal_title: string | null;
  name: string;
  description: string;
  tier: BadgeTier;
  icon: string;
};

export type CreditBalance = {
  free: number;
  bonus: number;
  total: number;
  free_monthly: number;
  free_daily?: number;
  /** Credits earned from rewarded ads today (daily mode). */
  ad_credits_today?: number;
  allowance_period?: "daily" | "monthly";
  resets_at: string;
  ad_reward: number;
  ads_left_today: number;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta: { actions?: { type: string; goal_id?: string }[] };
  created_at: string;
  pending?: boolean;
};

export type CoachAction =
  | { type: "goal_created"; goal: Goal }
  | { type: "goal_updated"; goal: Goal }
  | { type: "progress_logged"; goal: Goal; new_badges: EarnedBadge[]; new_milestones?: ReachedMilestone[] };

export type CoachResponse = { reply: string; actions: CoachAction[]; credits: CreditBalance };
