import { test } from "node:test";
import assert from "node:assert/strict";
import { describeGoal, fmtTime } from "./whatwhen";
import { addDays } from "./dates";

const today = "2026-11-23";
const base = {
  start_value: 0, progress_total: 0, reminder_time: null, current_streak: 0, status: "active" as const,
  completed_at: null, period: null, period_target: null, target_value: null, deadline: null,
  created_at: "2026-11-23T10:00:00Z",
};

test("car target: what, when, needed pace, time progress", () => {
  const w = describeGoal({ ...base, kind: "target", unit: "$", target_value: 45000, start_value: 5000,
    deadline: "2027-06-23", created_at: "2026-11-23T00:00:00Z" }, [], today);
  assert.equal(w.what, "$45K");
  assert.equal(w.when, "by Jun 23, 2027");
  assert.deepEqual(w.metrics.map((m) => m.label), ["Left", "Time left", "Needed"]);
  assert.equal(w.metrics[0]!.value, "$40K");
  assert.equal(w.metrics[1]!.value, "7 months");
  assert.equal(w.metrics[2]!.value, "$5,750/mo"); // 40000 / 212 days * 30.44 = 5,743 -> rounded up to $10
  assert.equal(w.timeProgress, 0);
});

test("target behind schedule and overdue", () => {
  const logs = [{ local_date: addDays(today, -40), amount: 100 }];
  const w = describeGoal({ ...base, kind: "target", unit: "$", target_value: 10000, deadline: addDays(today, 30),
    created_at: addDays(today, -60) + "T00:00:00Z", progress_total: 100 }, logs, today);
  assert.deepEqual(w.status, { label: "Behind", tone: "warn" });
  assert.ok(w.timeProgress! > 0.6 && w.timeProgress! < 0.7);
  const o = describeGoal({ ...base, kind: "target", unit: "$", target_value: 100, deadline: addDays(today, -3) }, [], today);
  assert.equal(o.status!.label, "Overdue");
  assert.equal(o.metrics[1]!.value, "3 days overdue");
});

test("habit: schedule with reminder and challenge end date", () => {
  const logs = [{ local_date: today, amount: 10 }];
  const w = describeGoal({ ...base, kind: "habit", unit: "minutes", period: "daily", period_target: 10,
    reminder_time: "07:30:00", deadline: addDays(today, 29), current_streak: 4 }, logs, today);
  assert.equal(w.what, "10 minutes a day");
  assert.equal(w.when, "Every day · 7:30 AM · until Dec 22");
  assert.equal(w.metrics[0]!.tone, "good");
  assert.ok(w.metrics.some((m) => m.label === "Ends in"));
  assert.equal(fmtTime("00:05"), "12:05 AM");
  assert.equal(fmtTime("13:00"), "1:00 PM");
});
