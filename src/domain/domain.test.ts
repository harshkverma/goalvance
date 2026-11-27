import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, periodEnd, periodStart } from "./dates";
import {
  dailyTotals, formatAmount, humanizeUntil, nextStreakBadge, periodProgress, projectTarget, streakAtRisk, targetProgress,
} from "./progress";
import { quickAmountsFor } from "./templates";
import type { BadgeDefinition } from "../types/models";

test("period boundaries match the DB (ISO weeks, calendar months)", () => {
  assert.equal(periodStart("2026-11-23", "weekly"), "2026-11-23"); // Monday
  assert.equal(periodStart("2026-11-29", "weekly"), "2026-11-23"); // Sunday
  assert.equal(periodEnd("2026-11-23", "weekly"), "2026-11-29");
  assert.equal(periodStart("2026-02-17", "monthly"), "2026-02-01");
  assert.equal(periodEnd("2028-02-10", "monthly"), "2028-02-29"); // leap year
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(daysBetween("2026-11-01", "2026-11-23"), 22);
});

test("period progress sums only the current period", () => {
  const checkIns = [
    { local_date: "2026-11-22", amount: 2 }, // previous week (Sun)
    { local_date: "2026-11-23", amount: 1 },
    { local_date: "2026-11-25", amount: 1 },
  ];
  assert.equal(periodProgress({ period: "weekly", period_target: 3 }, checkIns, "2026-11-25"), 2 / 3);
  assert.equal(periodProgress({ period: "daily", period_target: 1 }, checkIns, "2026-11-25"), 1);
});

test("target progress + projection for a home down payment", () => {
  const goal = {
    target_value: 60000, start_value: 20000, progress_total: 4000, deadline: "2028-11-23",
    created_at: "2026-09-23T00:00:00Z", period: "monthly" as const, period_target: 2000,
  };
  assert.equal(targetProgress(goal), 0.4);
  const checkIns = [
    { local_date: "2026-09-25", amount: 2000 },
    { local_date: "2026-10-25", amount: 2000 },
  ];
  const p = projectTarget(goal, checkIns, "2026-11-23");
  assert.equal(p.remaining, 36000);
  // ~$65.6/day pace -> ~549 days
  assert.ok(p.eta! > "2028-05-01" && p.eta! < "2028-06-30", `eta ${p.eta}`);
  assert.equal(p.onTrack, true);
});

test("projection uses planned cadence on day one, null without any pace", () => {
  const base = { target_value: 1200, start_value: 0, progress_total: 0, deadline: null, created_at: "2026-11-23T10:00:00Z" };
  const planned = projectTarget({ ...base, period: "monthly", period_target: 100 }, [], "2026-11-23");
  assert.ok(planned.eta && daysBetween("2026-11-23", planned.eta) > 360 && daysBetween("2026-11-23", planned.eta) < 370);
  assert.equal(projectTarget({ ...base, period: null, period_target: null }, [], "2026-11-23").eta, null);
});

test("next badge ladder", () => {
  const defs = [3, 7, 10, 14, 30].map((t, i) => ({
    code: `streak_d_${t}`, name: `${t}`, description: "", tier: "bronze", period: "daily", threshold: t, icon: "flame", sort_order: i,
  })) as BadgeDefinition[];
  const n = nextStreakBadge(defs, "daily", 8)!;
  assert.equal(n.badge.code, "streak_d_10");
  assert.equal(n.remaining, 2);
  assert.ok(Math.abs(n.progress - 1 / 3) < 1e-9);
  assert.equal(nextStreakBadge(defs, "daily", 30), null);
  assert.equal(nextStreakBadge(defs, null, 3), null);
});

test("streak at risk only on the last day of the period", () => {
  const g = { period: "daily" as const, period_target: 10, current_streak: 5 };
  assert.equal(streakAtRisk(g, 0, "2026-11-23"), true);
  assert.equal(streakAtRisk(g, 10, "2026-11-23"), false);
  assert.equal(streakAtRisk({ ...g, period: "weekly" }, 0, "2026-11-25"), false);  // Wed
  assert.equal(streakAtRisk({ ...g, period: "weekly" }, 0, "2026-11-29"), true);   // Sun
});

test("formatting helpers", () => {
  assert.equal(formatAmount(60000, "$"), "$60K");
  assert.equal(formatAmount(-250, "$"), "-$250");
  assert.equal(formatAmount(12.5, "km"), "12.5 km");
  assert.equal(humanizeUntil("2026-11-23", "2026-11-30"), "7 days");
  assert.equal(humanizeUntil("2026-11-23", "2029-02-23"), "2 yrs 3 mos");
  assert.deepEqual(quickAmountsFor({ unit: "pushups", period_target: 100, kind: "habit" }), [30, 50, 100]);
  assert.equal(dailyTotals([{ local_date: "2026-11-23", amount: 3 }], "2026-11-23", 7).at(-1)!.total, 3);
});
