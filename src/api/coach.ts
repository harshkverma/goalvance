import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { invokeFunction, supabase } from "@/lib/supabase";
import { qk } from "@/lib/queryClient";
import { badgeCelebrations, useCelebrations } from "@/stores/celebrations";
import type { ChatMessage, CoachResponse, Goal } from "@/types/models";

const PAGE = 30;
type Page = ChatMessage[];

/** Chat history, newest first (for an inverted list), paginated by created_at. */
export function useChatHistory() {
  return useInfiniteQuery({
    queryKey: qk.chat,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      let q = supabase.from("chat_messages").select("id,role,content,meta,created_at")
        .order("created_at", { ascending: false }).limit(PAGE);
      if (pageParam) q = q.lt("created_at", pageParam);
      const { data, error } = await q;
      if (error) throw error;
      return data as Page;
    },
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1]!.created_at : null),
  });
}

export function useSendMessage() {
  const qc = useQueryClient();
  const celebrate = useCelebrations((s) => s.push);

  const prepend = (msgs: ChatMessage[]) =>
    qc.setQueryData<InfiniteData<Page>>(qk.chat, (old) => {
      if (!old) return { pages: [msgs], pageParams: [null] };
      const [first = [], ...rest] = old.pages;
      return { ...old, pages: [[...msgs, ...first], ...rest] };
    });
  const remove = (id: string) =>
    qc.setQueryData<InfiniteData<Page>>(qk.chat, (old) =>
      old && { ...old, pages: old.pages.map((p) => p.filter((m) => m.id !== id)) });

  return useMutation({
    mutationFn: (message: string) => invokeFunction<CoachResponse>("ai-coach", { message }),
    onMutate: (message) => {
      const tempId = `temp-${Date.now()}`;
      prepend([{ id: tempId, role: "user", content: message, meta: {}, created_at: new Date().toISOString(), pending: true }]);
      return { tempId };
    },
    onSuccess: (res, _msg, ctx) => {
      qc.setQueryData<InfiniteData<Page>>(qk.chat, (old) =>
        old && { ...old, pages: old.pages.map((p) => p.map((m) => (m.id === ctx?.tempId ? { ...m, pending: false } : m))) });
      prepend([{
        id: `a-${Date.now()}`, role: "assistant", content: res.reply,
        meta: { actions: res.actions.map((a) => ({ type: a.type, goal_id: a.goal.id })) },
        created_at: new Date().toISOString(),
      }]);
      if (res.credits) qc.setQueryData(qk.credits, res.credits);
      void qc.invalidateQueries({ queryKey: qk.credits });

      for (const a of res.actions) {
        if (a.type === "progress_logged") {
          celebrate([
            ...(a.new_milestones ?? []).map((m) => ({ kind: "milestone" as const, milestone: m, goal: a.goal, next: null })),
            ...badgeCelebrations(a.new_badges),
          ]);
        }
        qc.setQueryData(qk.goal(a.goal.id), a.goal);
      }
      if (res.actions.length) {
        qc.setQueryData<Goal[]>(qk.goals, (old) => {
          if (!old) return old;
          const byId = new Map(old.map((g) => [g.id, g]));
          for (const a of res.actions) byId.set(a.goal.id, a.goal);
          return [...byId.values()];
        });
        qc.invalidateQueries({ queryKey: qk.goals });
        qc.invalidateQueries({ queryKey: qk.badges });
        qc.invalidateQueries({ queryKey: qk.recentCheckIns });
        qc.invalidateQueries({ queryKey: qk.milestones });
      }
    },
    onError: (_e, _m, ctx) => {
      if (ctx) remove(ctx.tempId);
      void qc.invalidateQueries({ queryKey: qk.credits });
    },
  });
}

export function useClearChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from("chat_messages").delete().eq("user_id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => qc.setQueryData(qk.chat, { pages: [[]], pageParams: [null] }),
  });
}
