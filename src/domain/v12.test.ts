import { test } from "node:test";
import assert from "node:assert/strict";
import { currentMilestone, dueLabel, metricValue, milestoneProgress, milestoneRemaining, milestoneTarget } from "./milestones";
import { describeDays, frequencyDays, upcomingCheckIns } from "./reminders";

const car = { start_value: 5000, progress_total: 3000, current_streak: 2, periods_met: 9, unit: "$", period: "monthly" as const };

test("milestone metrics mirror the server", () => {
  assert.equal(metricValue(car, "total"), 8000);
  assert.equal(metricValue(car, "streak"), 2);
  assert.equal(metricValue(car, "periods"), 9);
  assert.equal(milestoneProgress(car, { metric: "total", target_value: 10000, reached_at: null }), 0.8);
  assert.equal(milestoneProgress(car, { metric: "total", target_value: 10000, reached_at: "2026-11-01" }), 1);
  assert.equal(milestoneTarget(car, { metric: "total", target_value: 10000 }), "$10K");
  assert.equal(milestoneTarget({ ...car, period: "daily" }, { metric: "streak", target_value: 7 }), "7-day streak");
  assert.equal(milestoneRemaining(car, { metric: "total", target_value: 10000, reached_at: null }), "$2,000 to go");
  assert.equal(milestoneRemaining({ ...car, period: "weekly" }, { metric: "streak", target_value: 3, reached_at: null }), "1 more week");
});

test("current milestone is the first unreached by position", () => {
  const ms = [
    { position: 2, reached_at: null, title: "c" },
    { position: 0, reached_at: "x", title: "a" },
    { position: 1, reached_at: null, title: "b" },
  ];
  const c = currentMilestone(ms)!;
  assert.equal(c.milestone.title, "b");
  assert.equal(c.index, 2);
  assert.equal(c.total, 3);
  assert.equal(currentMilestone([{ position: 0, reached_at: "x" }]), null);
  assert.deepEqual(dueLabel("2026-11-24", "2026-11-26"), { text: "2d overdue", overdue: true });
  assert.equal(dueLabel("2026-11-30", "2026-11-26")!.text, "Due in 4d");
});

test("reminder frequency choices", () => {
  assert.deepEqual(frequencyDays("off", []), []);
  assert.deepEqual(frequencyDays("three_week", []), [1, 3, 5]);
  assert.deepEqual(frequencyDays("custom", [6, 2, 2, 9]), [2, 6]);
  // Thu Nov 26 2026, 6pm local; check-ins at 8pm on Mon/Wed/Fri
  const now = new Date(2026, 10, 26, 18, 0);
  const at = upcomingCheckIns({ frequency: "three_week", customDays: [], time: "20:00", now, skipToday: false, horizonDays: 7 });
  assert.deepEqual(at.map((d) => d.getDay()), [5, 1, 3]);
  const daily = upcomingCheckIns({ frequency: "daily", customDays: [], time: "20:00", now, skipToday: true, horizonDays: 3 });
  assert.equal(daily.length, 2); // today skipped
  assert.equal(describeDays([1, 2, 3, 4, 5]), "Weekdays");
  assert.equal(describeDays([1, 3]), "Mon, Wed");
});

import { forSpeech } from "../components/voiceText";
test("voice replies are cleaned for speech", () => {
  assert.equal(forSpeech("Great job! 🎉 **Next:** 1) Save $500"), "Great job! Next: Save $500");
});
