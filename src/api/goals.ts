import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { qk } from "@/lib/queryClient";
import { localDateString, addDays } from "@/domain/dates";
import { badgeCelebrations, useCelebrations, type Celebration } from "@/stores/celebrations";
import { haptics } from "@/lib/haptics";
import { toast } from "@/stores/toast";
import { formatAmount } from "@/domain/progress";
import type { CheckIn, EarnedBadge, Goal, GoalInput, Milestone, ReachedMilestone } from "@/types/models";

const unwrap = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

// ---------- Queries ----------
export function useGoals() {
  return useQuery({
    queryKey: qk.goals,
    queryFn: async () => {
      // Zero out streaks that lapsed while the user wasn't logging (cheap; only touches stale goals).
      await supabase.rpc("refresh_streaks").then(({ error }) => error && console.warn("refresh_streaks", error.message));
      return unwrap(await supabase.from("goals").select("*").neq("status", "archived")
        .order("status").order("created_at", { ascending: true })) as Goal[];
    },
  });
}

export function useGoal(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.goal(id),
    queryFn: async () => unwrap(await supabase.from("goals").select("*").eq("id", id).single()) as Goal,
    initialData: () => qc.getQueryData<Goal[]>(qk.goals)?.find((g) => g.id === id),
    enabled: !!id,
  });
}

/** Check-ins for one goal (last 400 days is plenty for charts + projections). */
export function useCheckIns(goalId: string) {
  return useQuery({
    queryKey: qk.checkIns(goalId),
    queryFn: async () =>
      unwrap(await supabase.from("check_ins").select("*").eq("goal_id", goalId)
        .gte("local_date", addDays(localDateString(), -400))
        .order("local_date", { ascending: false }).order("created_at", { ascending: false })) as CheckIn[],
  });
}

/** Recent check-ins across all goals (current week + month) for Home's "today" state. */
export function useRecentCheckIns() {
  return useQuery({
    queryKey: qk.recentCheckIns,
    queryFn: async () =>
      unwrap(await supabase.from("check_ins").select("id,goal_id,local_date,amount")
        .gte("local_date", addDays(localDateString(), -35))) as Pick<CheckIn, "id" | "goal_id" | "local_date" | "amount">[],
  });
}

// ---------- Mutations ----------
export function useCreateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GoalInput) =>
      unwrap(await supabase.from("goals").insert(input).select("*").single()) as Goal,
    onSuccess: (goal) => {
      qc.setQueryData<Goal[]>(qk.goals, (old) => (old ? [...old, goal] : [goal]));
      qc.invalidateQueries({ queryKey: qk.badges });
    },
  });
}

export function useUpdateGoal(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<GoalInput>) =>
      unwrap(await supabase.from("goals").update(patch).eq("id", id).select("*").single()) as Goal,
    onSuccess: (goal) => {
      qc.setQueryData(qk.goal(id), goal);
      qc.invalidateQueries({ queryKey: qk.goals });
    },
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { unwrap(await supabase.from("goals").delete().eq("id", id)); return id; },
    onSuccess: (id) => {
      qc.setQueryData<Goal[]>(qk.goals, (old) => old?.filter((g) => g.id !== id));
      qc.removeQueries({ queryKey: qk.goal(id) });
      qc.invalidateQueries({ queryKey: qk.profile });
      qc.invalidateQueries({ queryKey: qk.milestones });
    },
  });
}

type LogVars = { goal: Goal; amount: number; date?: string; note?: string };
type LogResult = {
  check_in_id: string; goal: Goal; new_badges: EarnedBadge[];
  new_milestones: ReachedMilestone[]; next_milestone: Milestone | null;
};

/**
 * Logs progress via the `log_check_in` RPC. Optimistic: the goal's totals bump immediately;
 * the server response (authoritative streak + newly earned badges) then replaces it.
 */
export function useLogCheckIn() {
  const qc = useQueryClient();
  const celebrate = useCelebrations((s) => s.push);
  return useMutation({
    mutationFn: async ({ goal, amount, date, note }: LogVars) =>
      unwrap(await supabase.rpc("log_check_in", {
        p_goal_id: goal.id, p_amount: amount, p_local_date: date ?? null, p_note: note ?? null,
      })) as LogResult,
    onMutate: async ({ goal, amount, date }) => {
      haptics.light();
      await qc.cancelQueries({ queryKey: qk.goals });
      const prevGoals = qc.getQueryData<Goal[]>(qk.goals);
      const prevRecent = qc.getQueryData(qk.recentCheckIns);
      const bump = (g: Goal) => (g.id === goal.id ? { ...g, progress_total: Number(g.progress_total) + amount } : g);
      qc.setQueryData<Goal[]>(qk.goals, (old) => old?.map(bump));
      qc.setQueryData<Goal>(qk.goal(goal.id), (old) => (old ? bump(old) : old));
      qc.setQueryData<any[]>(qk.recentCheckIns, (old) =>
        old ? [...old, { id: "optimistic", goal_id: goal.id, local_date: date ?? localDateString(), amount }] : old);
      return { prevGoals, prevRecent };
    },
    onError: (e, { goal }, ctx) => {
      haptics.warning();
      toast({ message: friendlyError(e as Error), icon: "alert-circle", tone: "error" });
      if (ctx?.prevGoals) qc.setQueryData(qk.goals, ctx.prevGoals);
      if (ctx?.prevRecent) qc.setQueryData(qk.recentCheckIns, ctx.prevRecent);
      qc.invalidateQueries({ queryKey: qk.goal(goal.id) });
    },
    onSuccess: (res, { goal, amount }) => {
      qc.setQueryData<Goal[]>(qk.goals, (old) => old?.map((g) => (g.id === res.goal.id ? res.goal : g)));
      qc.setQueryData(qk.goal(res.goal.id), res.goal);
      const party: Celebration[] = [
        ...res.new_milestones.map((m): Celebration => ({ kind: "milestone", milestone: m, goal: res.goal, next: res.next_milestone })),
        ...badgeCelebrations(res.new_badges),
      ];
      if (res.new_milestones.length) qc.invalidateQueries({ queryKey: qk.milestones });
      if (!party.length) {
        toast({
          message: `${amount > 0 ? "+" : ""}${formatAmount(amount, goal.unit)} · ${goal.title}`,
          icon: "checkmark-circle", tone: "success",
          action: { label: "Undo", onPress: () => undoCheckIn(qc, res.check_in_id, goal.id) },
        });
      }
      if (party.length) {
        haptics.success();
        celebrate(party);
        qc.invalidateQueries({ queryKey: qk.badges });
        qc.invalidateQueries({ queryKey: qk.credits });
      }
    },
    onSettled: (_r, _e, { goal }) => {
      qc.invalidateQueries({ queryKey: qk.checkIns(goal.id) });
      qc.invalidateQueries({ queryKey: qk.recentCheckIns });
      qc.invalidateQueries({ queryKey: qk.profile });
    },
  });
}

export function useDeleteCheckIn(goalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from("check_ins").delete().eq("id", id)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: qk.checkIns(goalId) });
      qc.invalidateQueries({ queryKey: qk.goal(goalId) });
      qc.invalidateQueries({ queryKey: qk.goals });
      qc.invalidateQueries({ queryKey: qk.recentCheckIns });
      qc.invalidateQueries({ queryKey: qk.profile });
    },
  });
}

async function undoCheckIn(qc: ReturnType<typeof useQueryClient>, checkInId: string, goalId: string) {
  const { error } = await supabase.from("check_ins").delete().eq("id", checkInId);
  if (error) { toast({ message: "Couldn't undo. Try again.", tone: "error", icon: "alert-circle" }); return; }
  for (const key of [qk.checkIns(goalId), qk.goal(goalId), qk.goals, qk.recentCheckIns, qk.profile]) {
    qc.invalidateQueries({ queryKey: key });
  }
}

export function friendlyError(e: Error): string {
  const m = e.message ?? "";
  if (m.includes("goal_limit_reached")) return "You've reached your goal limit.";
  if (m.includes("previous 2 days")) return "You can only log today or the last 2 days.";
  if (m.includes("Network") || m.includes("fetch")) return "You're offline. Check your connection.";
  return "Something went wrong. Please try again.";
}
