import { create } from "zustand";

export type Toast = {
  id: number;
  message: string;
  icon?: string;
  tone?: "default" | "success" | "error";
  action?: { label: string; onPress: () => void };
  duration?: number;
};

type ToastState = { current: Toast | null; show: (t: Omit<Toast, "id">) => void; hide: () => void };

let seq = 0;
export const useToast = create<ToastState>((set) => ({
  current: null,
  show: (t) => set({ current: { ...t, id: ++seq } }),
  hide: () => set({ current: null }),
}));

/** Imperative helper usable outside React components (e.g. in mutation callbacks). */
export const toast = (t: Omit<Toast, "id">) => useToast.getState().show(t);
