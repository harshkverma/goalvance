import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invokeFunction, supabase } from "@/lib/supabase";
import { qk } from "@/lib/queryClient";
import type { BadgeDefinition, CreditBalance, Profile, UserBadge } from "@/types/models";

export function useProfile(enabled = true) {
  return useQuery({
    queryKey: qk.profile,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").single();
      if (error) throw error;
      return data as Profile;
    },
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Pick<Profile, "display_name" | "avatar_url" | "onboarded" | "interests">>) => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("profiles").update(patch).eq("id", user!.id).select("*").single();
      if (error) throw error;
      return data as Profile;
    },
    onSuccess: (p) => qc.setQueryData(qk.profile, p),
  });
}

export function useCredits() {
  return useQuery({
    queryKey: qk.credits,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_credit_balance");
      if (error) throw error;
      return data as CreditBalance;
    },
    staleTime: 10_000,
  });
}

/** Server grants credits asynchronously (ad SSV / store webhook): poll briefly for the new balance. */
export function usePollCredits() {
  const qc = useQueryClient();
  return async (previousTotal: number, attempts = 6) => {
    for (let i = 0; i < attempts; i++) {
      await new Promise((r) => setTimeout(r, 1500 + i * 500));
      const fresh = await qc.fetchQuery({
        queryKey: qk.credits, staleTime: 0,
        queryFn: async () => (await supabase.rpc("get_credit_balance")).data as CreditBalance,
      });
      if (fresh && fresh.total > previousTotal) return fresh;
    }
    return null;
  };
}

export function useBadgeDefinitions() {
  return useQuery({
    queryKey: qk.badgeDefs,
    queryFn: async () => {
      const { data, error } = await supabase.from("badge_definitions").select("*").order("sort_order");
      if (error) throw error;
      return data as BadgeDefinition[];
    },
    staleTime: 24 * 3600_000,
  });
}

export function useMyBadges() {
  return useQuery({
    queryKey: qk.badges,
    queryFn: async () => {
      const { data, error } = await supabase.from("user_badges").select("*").order("earned_at", { ascending: false });
      if (error) throw error;
      return data as UserBadge[];
    },
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: async () => {
      await invokeFunction("delete-account");
      await supabase.auth.signOut({ scope: "local" });
    },
  });
}
