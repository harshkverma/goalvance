import { test } from "node:test";
import assert from "node:assert/strict";
import { periodIndex, addDays } from "./dates";
import { bestWeekday, completionRate, periodSeries, shieldOpportunity, weekActivity } from "./insights";

const today = "2026-11-23"; // Monday

test("periodIndex mirrors SQL (consecutive periods differ by 1)", () => {
  assert.equal(periodIndex("2000-01-03", "daily"), 0);
  assert.equal(periodIndex("2026-11-24", "daily") - periodIndex(today, "daily"), 1);
  assert.equal(periodIndex("2026-11-29", "weekly"), periodIndex(today, "weekly"));      // Sun same ISO week
  assert.equal(periodIndex("2026-11-30", "weekly") - periodIndex(today, "weekly"), 1);
  assert.equal(periodIndex("2027-01-15", "monthly") - periodIndex("2026-12-31", "monthly"), 1);
});

test("shield opportunity: missed yesterday after a 4-day run", () => {
  const goal = { period: "daily" as const, period_target: 10, status: "active" as const };
  const logs = [2, 3, 4, 5].map((d) => ({ local_date: addDays(today, -d), amount: 10 }));
  assert.deepEqual(shieldOpportunity(goal, logs, [], today), { restoredStreak: 5, missedPeriodIx: periodIndex(today, "daily") - 1 });
  // Logged today as well -> streak after shielding includes today
  assert.equal(shieldOpportunity(goal, [...logs, { local_date: today, amount: 10 }], [], today)!.restoredStreak, 6);
  // Already shielded, or yesterday was met, or nothing to save
  assert.equal(shieldOpportunity(goal, logs, [periodIndex(today, "daily") - 1], today), null);
  assert.equal(shieldOpportunity(goal, [...logs, { local_date: addDays(today, -1), amount: 10 }], [], today), null);
  assert.equal(shieldOpportunity(goal, [{ local_date: addDays(today, -5), amount: 10 }], [], today), null);
  assert.equal(shieldOpportunity({ ...goal, status: "paused" }, logs, [], today), null);
});

test("completion rate, series, best weekday, week activity", () => {
  const goal = { period: "weekly" as const, period_target: 2, created_at: "2026-08-01T00:00:00Z" };
  const logs = [1, 2, 3, 4].flatMap((w) => [0, 1].map((d) => ({ local_date: addDays(today, -7 * w + d), amount: 1 })));
  assert.equal(completionRate(goal, logs, today, 8), 4 / 8);
  const s = periodSeries(goal, logs, today, 6);
  assert.equal(s.length, 6);
  assert.deepEqual(s.map((x) => x.total), [0, 2, 2, 2, 2, 0]);
  assert.equal(bestWeekday([{ local_date: "2026-11-23", amount: 1 }, { local_date: "2026-11-16", amount: 1 }]), 1);
  const wa = weekActivity(["a", "b"], [{ goal_id: "a", local_date: today, amount: 1 }, { goal_id: "x", local_date: today, amount: 1 }], today);
  assert.equal(wa.at(-1)!.value, 0.5);
  assert.equal(wa[0]!.value, 0);
});
