import { create } from "zustand";
import type { EarnedBadge, Goal, Milestone, ReachedMilestone } from "@/types/models";

export type Celebration =
  | ({ kind: "badge" } & EarnedBadge)
  | { kind: "milestone"; milestone: ReachedMilestone; goal: Pick<Goal, "id" | "title" | "emoji" | "image_url" | "color" | "status">;
      next: Milestone | null };

/** Queue of things to celebrate; <CelebrationHost/> shows them one at a time (milestones first). */
type Celebrations = {
  queue: Celebration[];
  push: (items: Celebration[]) => void;
  shift: () => void;
};

export const useCelebrations = create<Celebrations>((set) => ({
  queue: [],
  push: (items) => {
    if (!items.length) return;
    set((s) => ({ queue: [...s.queue, ...items].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "milestone" ? -1 : 1)) }));
  },
  shift: () => set((s) => ({ queue: s.queue.slice(1) })),
}));

export const badgeCelebrations = (badges: EarnedBadge[]): Celebration[] => badges.map((b) => ({ kind: "badge", ...b }));
