// Check-in reminder frequency: users choose how often (or never) they're nudged.
export type CheckInFrequency = "off" | "daily" | "weekdays" | "three_week" | "weekly" | "custom";

export const FREQUENCY_OPTIONS: { value: CheckInFrequency; label: string; hint: string }[] = [
  { value: "daily", label: "Every day", hint: "One gentle nudge each day" },
  { value: "weekdays", label: "Weekdays", hint: "Monday to Friday" },
  { value: "three_week", label: "3× a week", hint: "Mon, Wed, Fri" },
  { value: "weekly", label: "Weekly", hint: "Sunday recap" },
  { value: "custom", label: "Custom days", hint: "Pick your days" },
  { value: "off", label: "Off", hint: "No check-in reminders" },
];

/** Weekdays (0=Sun..6=Sat) a frequency fires on. */
export function frequencyDays(freq: CheckInFrequency, custom: number[]): number[] {
  switch (freq) {
    case "off": return [];
    case "daily": return [0, 1, 2, 3, 4, 5, 6];
    case "weekdays": return [1, 2, 3, 4, 5];
    case "three_week": return [1, 3, 5];
    case "weekly": return [0];
    case "custom": return [...new Set(custom)].filter((d) => d >= 0 && d <= 6).sort();
  }
}

/** Upcoming reminder moments (local time) within the next `horizonDays`. */
export function upcomingCheckIns(opts: {
  frequency: CheckInFrequency; customDays: number[]; time: string; now: Date; skipToday: boolean; horizonDays?: number;
}): Date[] {
  const days = new Set(frequencyDays(opts.frequency, opts.customDays));
  const [h, m] = opts.time.split(":").map(Number);
  const out: Date[] = [];
  for (let i = 0; i < (opts.horizonDays ?? 14); i++) {
    const at = new Date(opts.now.getFullYear(), opts.now.getMonth(), opts.now.getDate() + i, h!, m!, 0, 0);
    if (at <= opts.now || !days.has(at.getDay())) continue;
    if (i === 0 && opts.skipToday) continue;
    out.push(at);
  }
  return out;
}

export const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];
export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function describeDays(days: number[]): string {
  const s = [...days].sort().join(",");
  if (s === "0,1,2,3,4,5,6") return "Every day";
  if (s === "1,2,3,4,5") return "Weekdays";
  if (s === "0,6") return "Weekends";
  if (!days.length) return "Never";
  return [...days].sort().map((d) => WEEKDAY_NAMES[d]).join(", ");
}
