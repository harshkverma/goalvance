import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { invokeFunction, supabase } from "@/lib/supabase";
import { qk } from "@/lib/queryClient";
import type { Goal, PlanStatus, StreakShield } from "@/types/models";

export function usePlan() {
  return useQuery({
    queryKey: qk.plan,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_plan_status");
      if (error) throw error;
      return data as PlanStatus;
    },
    staleTime: 60_000,
  });
}

export const useIsPlus = () => usePlan().data?.is_plus ?? false;

/** Mirrors RevenueCat -> our DB right away (webhooks also do this, asynchronously). */
export function useSyncPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => invokeFunction<PlanStatus>("sync-subscription"),
    onSuccess: (plan) => {
      qc.setQueryData(qk.plan, plan);
      qc.invalidateQueries({ queryKey: qk.credits });
      qc.invalidateQueries({ queryKey: qk.profile });
    },
  });
}

export function useShields(goalId: string) {
  return useQuery({
    queryKey: qk.shields(goalId),
    queryFn: async () => {
      const { data, error } = await supabase.from("streak_shields").select("*").eq("goal_id", goalId);
      if (error) throw error;
      return data as StreakShield[];
    },
  });
}

export function useApplyShield(goalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("use_streak_shield", { p_goal_id: goalId });
      if (error) throw new Error(error.message);
      return data as Goal;
    },
    onSuccess: (goal) => {
      qc.setQueryData(qk.goal(goalId), goal);
      qc.invalidateQueries({ queryKey: qk.goals });
      qc.invalidateQueries({ queryKey: qk.shields(goalId) });
      qc.invalidateQueries({ queryKey: qk.plan });
      qc.invalidateQueries({ queryKey: qk.badges });
    },
  });
}

export function useResetData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("reset_my_data");
      if (error) throw error;
    },
    onSuccess: () => {
      for (const key of [qk.goals, qk.badges, qk.chat, qk.profile, qk.plan, qk.recentCheckIns, qk.milestones]) {
        qc.invalidateQueries({ queryKey: key });
      }
      qc.removeQueries({ queryKey: ["check-ins"] });
      qc.removeQueries({ queryKey: ["daily-briefing"] });
      void qc.invalidateQueries({ queryKey: ["daily-briefing"] });
    },
  });
}

/** GDPR-style export: everything we store about the user, as a JSON file in the share sheet. */
export async function exportMyData() {
  const tables = ["profiles", "goals", "goal_milestones", "check_ins", "user_badges", "streak_shields", "chat_messages", "credit_ledger", "briefing_preferences", "daily_briefings"] as const;
  const results = await Promise.all(tables.map((t) => supabase.from(t).select("*").limit(10000)));
  const data: Record<string, unknown> = { exported_at: new Date().toISOString(), app: "Goalvance" };
  tables.forEach((t, i) => { data[t] = results[i]!.data ?? []; });
  const file = new File(Paths.cache, `goalvance-export-${new Date().toISOString().slice(0, 10)}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(data, null, 2));
  await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: "Export my Goalvance data", UTI: "public.json" });
}
