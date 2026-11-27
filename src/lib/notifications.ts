import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { Goal } from "@/types/models";
import { upcomingCheckIns, type CheckInFrequency } from "@/domain/reminders";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
  }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("reminders", {
      name: "Habit reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

const REMINDER_PREFIX = "goal-reminder:";

/**
 * Local daily reminders, one per active goal with a reminder_time. Re-synced whenever goals
 * change; idempotent (cancels ours, then reschedules). No push server needed at this stage.
 */
/** iOS keeps at most 64 pending local notifications per app; stay under it. */
const MAX_GOAL_NOTIFICATIONS = 44;

/**
 * Per-goal reminders at each goal's reminder_time on its chosen weekdays (reminder_days).
 * Every day -> one DAILY trigger; specific days -> one WEEKLY trigger per day.
 * Idempotent: cancels ours, then reschedules.
 */
export async function syncReminders(goals: Goal[], enabled: boolean) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(REMINDER_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!enabled) return;
  const due = goals.filter((g) => g.status === "active" && g.reminder_time && (g.reminder_days ?? []).length > 0);
  if (!due.length || !(await ensureNotificationPermission())) return;

  let budget = MAX_GOAL_NOTIFICATIONS;
  for (const g of due) {
    const [hour, minute] = g.reminder_time!.split(":").map(Number);
    const days = g.reminder_days ?? [0, 1, 2, 3, 4, 5, 6];
    const unit = g.period === "weekly" ? "week" : g.period === "monthly" ? "month" : "day";
    const content = {
      title: `${g.emoji ?? "✨"} ${g.title}`,
      body: g.current_streak > 0 ? `Keep your ${g.current_streak}-${unit} streak alive!` : "A small step today counts.",
      data: { url: `/goal/${g.id}` },
    };
    if (days.length === 7) {
      if (budget-- <= 0) break;
      await Notifications.scheduleNotificationAsync({
        identifier: `${REMINDER_PREFIX}${g.id}`, content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: hour!, minute: minute!, channelId: "reminders" },
      });
    } else {
      for (const d of days) {
        if (budget-- <= 0) break;
        await Notifications.scheduleNotificationAsync({
          identifier: `${REMINDER_PREFIX}${g.id}:${d}`, content,
          // expo-notifications weekday: 1 = Sunday ... 7 = Saturday
          trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: d + 1, hour: hour!, minute: minute!, channelId: "reminders" },
        });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Daily check-in: one friendly nudge per day at the user's chosen time.
// Scheduled 7 days ahead as individual notifications so that today's can be
// skipped once the user has already checked in (re-synced on every app open).
// ---------------------------------------------------------------------------
const CHECKIN_PREFIX = "daily-checkin:";
const CHECKIN_MESSAGES = [
  { title: "How did today go? ✨", body: "Take 10 seconds to log your progress and keep your streak alive." },
  { title: "Time for your check-in 🔥", body: "Your streaks are waiting. Tap to log today's wins." },
  { title: "Small steps count 👣", body: "Even a little progress today moves you forward. Log it now." },
  { title: "Don't break the chain ⛓️", body: "A quick check-in keeps your momentum going." },
  { title: "Your future self says thanks 🙌", body: "Log today's progress in Goalvance." },
  { title: "Quick check-in? ✅", body: "See how close you are to your goals today." },
  { title: "Keep it going 🚀", body: "You're building something. Log today's progress." },
];

export async function syncDailyCheckIn(opts: {
  frequency: CheckInFrequency; customDays: number[]; time: string; checkedInToday: boolean;
}) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((n) => n.identifier.startsWith(CHECKIN_PREFIX))
    .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (opts.frequency === "off") return;
  const when = upcomingCheckIns({ frequency: opts.frequency, customDays: opts.customDays, time: opts.time,
    now: new Date(), skipToday: opts.checkedInToday, horizonDays: 14 });
  if (!when.length || !(await ensureNotificationPermission())) return;

  for (const [i, at] of when.slice(0, 14).entries()) {
    const msg = opts.frequency === "weekly"
      ? { title: "Your weekly check-in 📅", body: "How did this week go? Log your wins and see how close your next milestone is." }
      : CHECKIN_MESSAGES[(at.getDate() + i) % CHECKIN_MESSAGES.length]!;
    await Notifications.scheduleNotificationAsync({
      identifier: `${CHECKIN_PREFIX}${at.toISOString().slice(0, 16)}`,
      content: { ...msg, data: { url: "/" } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: "reminders" },
    });
  }
}
