import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

export function useDailyBriefing(day: string) {
  const id = useAuth().session?.user.id;
  const qc = useQueryClient();
  const key = ["daily-briefing", id, day] as const;
  const query = useQuery({ queryKey: key, enabled: !!id, staleTime: 60_000, refetchInterval: 60_000, queryFn: async () => {
    const { data: prefs, error } = await supabase.from("briefing_preferences").select("enabled").eq("user_id", id!).maybeSingle();
    if (error) throw error;
    if (!prefs?.enabled) return { enabled: false, summary: null as string | null };
    const { data, error: e } = await supabase.from("daily_briefings").select("summary").eq("user_id", id!).eq("local_day", day).maybeSingle();
    if (e) throw e;
    return { enabled: true, summary: (data?.summary as string | null | undefined) ?? null };
  } });
  const toggle = useMutation({ mutationFn: async (enabled: boolean) => {
    if (!id) throw new Error("Sign in first");
    const { error } = await supabase.from("briefing_preferences").upsert({ user_id: id, enabled }, { onConflict: "user_id" });
    if (error) throw error;
    return enabled;
  }, onSuccess: enabled => { qc.setQueryData(key, { enabled, summary: null }); void qc.invalidateQueries({ queryKey: ["daily-briefing", id] }); } });
  return { ...query, toggle };
}
