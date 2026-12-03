import { useEffect } from "react";
import { AppState } from "react-native";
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
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.credits,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_credit_balance");
      if (error) throw error;
      return data as CreditBalance;
    },
    staleTime: 10_000,
    refetchOnMount: "always",
    // Recover automatically if the request fails or the last known daily balance expires.
    // Normal, healthy balances are not polled.
    refetchInterval: (q) => {
      if (q.state.status === "error") return 30_000;
      const balance = q.state.data;
      if (balance?.allowance_period === "daily" && Date.parse(balance.resets_at) <= Date.now()) {
        return 30_000;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });
  const resetsAt = query.data?.resets_at;
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void qc.invalidateQueries({ queryKey: qk.credits }, { cancelRefetch: false });
    });
    return () => sub.remove();
  }, [qc]);
  useEffect(() => {
    if (query.data?.allowance_period !== "daily" || !resetsAt) return;
    const remaining = Date.parse(resetsAt) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const timer = setTimeout(() => {
      void qc.invalidateQueries({ queryKey: qk.credits }, { cancelRefetch: false });
    }, Math.max(1000, remaining + 1000));
    return () => clearTimeout(timer);
  }, [qc, resetsAt, query.data?.allowance_period]);
  return query;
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
