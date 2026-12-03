import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "system" | "light" | "dark";

type Prefs = {
  themeMode: ThemeMode;
  /** Custom accent color (Plus). null = brand default. */
  accent: string | null;
  remindersEnabled: boolean;
  achievementNotifications: boolean;
  setAchievementNotifications: (v: boolean) => void;
  /** Daily "how did today go?" check-in notification. */
  dailyCheckIn: boolean;
  dailyCheckInTime: string; // "HH:MM"
  haptics: boolean;
  lastReviewAsk: number | null;
  /** Check-in reminder frequency (users choose how often, or off). */
  checkInFrequency: import("@/domain/reminders").CheckInFrequency;
  checkInDays: number[];
  /** Collapsed state of the Goals page sections. */
  collapsed: { inProgress: boolean; completed: boolean };
  setThemeMode: (m: ThemeMode) => void;
  setAccent: (c: string | null) => void;
  setRemindersEnabled: (v: boolean) => void;
  setDailyCheckIn: (v: boolean) => void;
  setDailyCheckInTime: (t: string) => void;
  setHaptics: (v: boolean) => void;
  setLastReviewAsk: (t: number) => void;
  setCheckInFrequency: (f: import("@/domain/reminders").CheckInFrequency) => void;
  setCheckInDays: (d: number[]) => void;
  toggleSection: (k: "inProgress" | "completed") => void;
};

/** Device-local preferences (persisted). Account data lives in Supabase. */
export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      themeMode: "system",
      accent: null,
      remindersEnabled: true,
      achievementNotifications: true,
      setAchievementNotifications: (achievementNotifications) => set({ achievementNotifications }),
      dailyCheckIn: true,
      dailyCheckInTime: "20:00",
      haptics: true,
      lastReviewAsk: null,
      checkInFrequency: "daily",
      checkInDays: [1, 3, 5],
      collapsed: { inProgress: false, completed: true },
      setCheckInFrequency: (checkInFrequency) => set({ checkInFrequency, dailyCheckIn: checkInFrequency !== "off" }),
      setCheckInDays: (checkInDays) => set({ checkInDays }),
      toggleSection: (k) => set((s) => ({ collapsed: { ...s.collapsed, [k]: !s.collapsed[k] } })),
      setThemeMode: (themeMode) => set({ themeMode }),
      setAccent: (accent) => set({ accent }),
      setDailyCheckIn: (dailyCheckIn) => set({ dailyCheckIn }),
      setDailyCheckInTime: (dailyCheckInTime) => set({ dailyCheckInTime }),
      setLastReviewAsk: (lastReviewAsk) => set({ lastReviewAsk }),
      setRemindersEnabled: (remindersEnabled) => set({ remindersEnabled }),
      setHaptics: (haptics) => set({ haptics }),
    }),
    {
      name: "goalvance-prefs", storage: createJSONStorage(() => AsyncStorage), version: 2,
      // v1 had only an on/off daily check-in.
      migrate: (state: any, version) => {
        if (version < 2 && state) state.checkInFrequency = state.dailyCheckIn === false ? "off" : "daily";
        return state;
      },
    },
  ),
);
