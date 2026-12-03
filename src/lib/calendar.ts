import * as Calendar from "expo-calendar/legacy";
import { Alert } from "react-native";
import type { Goal } from "@/types/models";

/** Open the native calendar composer; user chooses calendar, time and recurrence. No calendar reads. */
export async function addGoalToCalendar(goal: Goal, action?: string) {
  try {
    const startDate = new Date();
    startDate.setMinutes(0, 0, 0);
    startDate.setHours(startDate.getHours() + 1);
    const endDate = new Date(startDate.getTime() + 30 * 60_000);
    await Calendar.createEventInCalendarAsync({ title: goal.title, startDate, endDate, notes: action || "Goalvance focus session" });
  } catch {
    Alert.alert("Calendar unavailable", "Open your device calendar and add a focus session manually. No calendar access is required by Goalvance.");
  }
}
