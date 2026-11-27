import { AppState } from "react-native";
import { focusManager, QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: 2,
      refetchOnReconnect: true,
    },
    mutations: { retry: 0 },
  },
});

// Refetch stale data when the app returns to the foreground (new day = new streak state).
AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));

export const qk = {
  profile: ["profile"] as const,
  credits: ["credits"] as const,
  goals: ["goals"] as const,
  goal: (id: string) => ["goals", id] as const,
  checkIns: (goalId: string) => ["check-ins", goalId] as const,
  recentCheckIns: ["check-ins", "recent"] as const,
  badgeDefs: ["badge-defs"] as const,
  badges: ["badges"] as const,
  chat: ["chat"] as const,
  plan: ["plan"] as const,
  milestones: ["milestones"] as const,
  shields: (goalId: string) => ["shields", goalId] as const,
};
