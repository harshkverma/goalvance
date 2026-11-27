import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { qk } from "@/lib/queryClient";
import type { Milestone, MilestoneInput } from "@/types/models";

/** All of the user's milestones (small: ≤12 per goal). Grouped client-side by goal. */
export function useAllMilestones() {
  return useQuery({
    queryKey: qk.milestones,
    queryFn: async () => {
      const { data, error } = await supabase.from("goal_milestones").select("*").order("position");
      if (error) throw error;
      return data as Milestone[];
    },
  });
}

export function useGoalMilestones(goalId: string): { data: Milestone[]; isLoading: boolean } {
  const all = useAllMilestones();
  const data: Milestone[] = ((all.data ?? []) as Milestone[]).filter((m) => m.goal_id === goalId);
  return { data, isLoading: all.isLoading };
}

export function groupByGoal(ms: Milestone[]): Map<string, Milestone[]> {
  const m = new Map<string, Milestone[]>();
  for (const x of ms) m.set(x.goal_id, [...(m.get(x.goal_id) ?? []), x]);
  return m;
}

/** Replaces the upcoming (unreached) milestones; reached ones are kept by the server. */
export function useReplaceMilestones() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ goalId, items }: { goalId: string; items: MilestoneInput[] }) => {
      const { data, error } = await supabase.rpc("replace_milestones", { p_goal_id: goalId, p_items: items });
      if (error) throw new Error(error.message);
      return data as Milestone[];
    },
    onSuccess: (_d, { goalId }) => {
      qc.invalidateQueries({ queryKey: qk.milestones });
      qc.invalidateQueries({ queryKey: qk.goal(goalId) });
      qc.invalidateQueries({ queryKey: qk.goals });
    },
  });
}
