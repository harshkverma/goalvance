// Runs on Node 20+:  npx tsx --test supabase/functions/tests/shared.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt, validateCreateGoal, validateLogProgress, validateUpdateGoal } from "../_shared/coach.ts";
import { runAgent } from "../_shared/openai.ts";
import { derToRaw, verifySsv } from "../_shared/admob-ssv.ts";

const GOAL_ID = "3f2b8c1e-8a7d-4c1b-9e2f-1a2b3c4d5e6f";

test("create_goal: valid habit", () => {
  const r = validateCreateGoal({
    kind: "habit", title: "  Meditate ", category: "mindfulness", unit: "minutes",
    period: "daily", period_target: 10, plan: { summary: "Sit daily", milestones: [{ title: "7 days", due: "bad" }] },
  });
  assert.ok(r.ok);
  assert.equal(r.value.title, "Meditate");
  assert.equal(r.value.created_by_ai, true);
  assert.deepEqual((r.value.plan as any).milestones, [{ title: "7 days", due: null, value: null }]);
});

test("create_goal: target with cadence", () => {
  const r = validateCreateGoal({
    kind: "target", title: "House down payment", category: "finance", unit: "$",
    target_value: 60000, start_value: 12000, period: "monthly", period_target: 1500, deadline: "2028-06-01",
    plan: { summary: "Save monthly" },
  });
  assert.ok(r.ok);
  assert.equal(r.value.deadline, "2028-06-01");
});

test("create_goal: rejects incomplete or bogus input", () => {
  assert.equal(validateCreateGoal({ kind: "habit", title: "Gym", plan: {} }).ok, false);           // no cadence
  assert.equal(validateCreateGoal({ kind: "target", title: "Save", plan: {} }).ok, false);         // no target
  assert.equal(validateCreateGoal({ kind: "habit", title: "x", period: "daily", plan: {} }).ok, false); // half pair
  assert.equal(validateCreateGoal({ kind: "nope", title: "x" }).ok, false);
  const r = validateCreateGoal({ kind: "habit", title: "x", period: "daily", period_target: 1, category: "<script>", plan: {} });
  assert.ok(r.ok);
  assert.equal(r.value.category, "other");  // unknown enum falls back
});

test("update_goal / log_progress validation", () => {
  assert.equal(validateUpdateGoal({ goal_id: "1; drop table", title: "x" }).ok, false);
  assert.equal(validateUpdateGoal({ goal_id: GOAL_ID }).ok, false);
  const u = validateUpdateGoal({ goal_id: GOAL_ID, status: "paused" });
  assert.ok(u.ok && u.value.patch.status === "paused");
  assert.equal(validateLogProgress({ goal_id: GOAL_ID, amount: 0 }).ok, false);
  const l = validateLogProgress({ goal_id: GOAL_ID, amount: 5.123, date: "yesterday" });
  assert.ok(l.ok);
  assert.equal(l.value.amount, 5.12);
  assert.equal(l.value.date, null);
});

test("system prompt includes date and goals", () => {
  const p = buildSystemPrompt({ name: "Ana", today: "2026-11-23", weekday: "Monday", goals: [] });
  assert.match(p, /Monday 2026-11-23/);
  assert.match(p, /\(none yet\)/);
});

test("runAgent executes tool calls then returns text", async () => {
  const bodies: any[] = [];
  const responses = [
    { output: [
        { type: "reasoning", id: "rs_1", encrypted_content: "xyz" },
        { type: "function_call", call_id: "c1", name: "create_goal", arguments: '{"title":"Run"}' },
      ], usage: { input_tokens: 100, output_tokens: 20 } },
    { output: [{ type: "message", content: [{ type: "output_text", text: "Created your running goal!" }] }],
      usage: { input_tokens: 150, output_tokens: 10 } },
  ];
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(responses.shift()), { status: 200 });
  }) as typeof fetch;

  const calls: string[] = [];
  const res = await runAgent({
    apiKey: "k", model: "m", instructions: "sys", input: [{ role: "user", content: "I want to run" }],
    tools: [], fetchImpl: fakeFetch,
    execute: async (name, args) => { calls.push(`${name}:${args.title}`); return { ok: true }; },
  });
  assert.equal(res.text, "Created your running goal!");
  assert.deepEqual(calls, ["create_goal:Run"]);
  assert.deepEqual(res.usage, { input_tokens: 250, output_tokens: 30 });
  // Second request must echo reasoning + function_call and append the output
  const second = bodies[1].input;
  assert.equal(second[1].type, "reasoning");
  assert.equal(second[2].type, "function_call");
  assert.deepEqual(second[3], { type: "function_call_output", call_id: "c1", output: '{"ok":true}' });
  assert.equal(bodies[0].store, false);
});

test("runAgent forces a text answer on the last turn", async () => {
  const seen: string[] = [];
  const fakeFetch = (async (_u: string, init: RequestInit) => {
    const b = JSON.parse(String(init.body));
    seen.push(b.tool_choice);
    const out = b.tool_choice === "none"
      ? [{ type: "message", content: [{ type: "output_text", text: "ok" }] }]
      : [{ type: "function_call", call_id: "c", name: "log_progress", arguments: "{}" }];
    return new Response(JSON.stringify({ output: out }), { status: 200 });
  }) as typeof fetch;
  const res = await runAgent({ apiKey: "k", model: "m", instructions: "", input: [], tools: [], fetchImpl: fakeFetch,
    execute: async () => ({}), maxTurns: 3 });
  assert.deepEqual(seen, ["auto", "auto", "none"]);
  assert.equal(res.text, "ok");
});

test("runAgent surfaces API errors", async () => {
  const fakeFetch = (async () => new Response("rate limited", { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(
    runAgent({ apiKey: "k", model: "m", instructions: "", input: [], tools: [], fetchImpl: fakeFetch, execute: async () => ({}) }),
    (e: any) => e.status === 429,
  );
});

// ---- AdMob SSV with a real P-256 key ----
function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (b: Uint8Array) => {
    let v = Array.from(b); while (v.length > 1 && v[0] === 0 && !(v[1] & 0x80)) v = v.slice(1);
    if (v[0] & 0x80) v = [0, ...v];
    return [0x02, v.length, ...v];
  };
  const body = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
  return Uint8Array.from([0x30, body.length, ...body]);
}
const b64url = (b: Uint8Array) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

test("AdMob SSV: accepts valid, rejects tampered/stale", async () => {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const keys = new Map([["42", kp.publicKey]]);
  const now = Date.now();
  const msg = `ad_network=5450213213286189855&ad_unit=1234&reward_amount=3&reward_item=credits&timestamp=${now}` +
    `&transaction_id=tx123&user_id=${GOAL_ID}`;
  const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, new TextEncoder().encode(msg)));
  const der = rawToDer(raw);
  assert.deepEqual(derToRaw(der), raw);

  const url = new URL(`https://x.test/ad-reward?${msg}&signature=${b64url(der)}&key_id=42`);
  const p = await verifySsv(url, keys, { now });
  assert.equal(p.userId, GOAL_ID);
  assert.equal(p.transactionId, "tx123");

  const tampered = new URL(url.href.replace("reward_amount=3", "reward_amount=300"));
  await assert.rejects(verifySsv(tampered, keys, { now }), /invalid signature/);
  await assert.rejects(verifySsv(url, keys, { now: now + 2 * 3600_000 }), /stale/);
  await assert.rejects(verifySsv(new URL(url.href.replace("key_id=42", "key_id=7")), keys, { now }), /unknown key_id/);
});

// ---- RevenueCat -> Plus state ----
import { parsePlusState } from "../_shared/revenuecat.ts";

test("RevenueCat: active annual trial with grace period", () => {
  const s = parsePlusState({
    entitlements: { plus: { expires_date: "2026-12-01T00:00:00Z", grace_period_expires_date: "2026-12-17T00:00:00Z", product_identifier: "goalvance_plus_annual" } },
    subscriptions: { goalvance_plus_annual: { period_type: "trial", store: "app_store", unsubscribe_detected_at: null, billing_issues_detected_at: null } },
  });
  assert.equal(s.expiresAt, "2026-12-17T00:00:00.000Z");
  assert.equal(s.willRenew, true);
  assert.equal(s.periodType, "trial");
});

test("RevenueCat: cancelled, Play base plan id, lifetime, none", () => {
  const cancelled = parsePlusState({
    entitlements: { plus: { expires_date: "2027-01-01T00:00:00Z", product_identifier: "goalvance_plus:monthly" } },
    subscriptions: { goalvance_plus: { unsubscribe_detected_at: "2026-11-20T00:00:00Z", store: "play_store", period_type: "normal" } },
  });
  assert.equal(cancelled.willRenew, false);
  assert.equal(cancelled.store, "play_store");
  assert.equal(parsePlusState({ entitlements: { plus: { expires_date: null, product_identifier: "promo" } } }).expiresAt, "infinity");
  assert.deepEqual(parsePlusState({ entitlements: {} }).expiresAt, null);
});

test("coach prompt asks what/when follow-ups and requires an emoji", () => {
  const p = buildSystemPrompt({ name: "Ana", today: "2026-11-23", weekday: "Monday", goals: [] });
  assert.match(p, /WHAT and WHEN/);
  assert.match(p, /I want to buy a car/);
  const r = validateCreateGoal({ kind: "target", title: "Buy a car", category: "finance", unit: "$", target_value: 30000, plan: { summary: "x" } });
  assert.ok(r.ok);
  assert.equal(r.value.emoji, "💰"); // fallback when the model forgets one
});

import { sanitizeMilestones, TOOLS, validateSetMilestones } from "../_shared/coach.ts";

test("milestones: required on create, sanitized, set_milestones tool exists", () => {
  const create = TOOLS.find((t) => t.name === "create_goal")!;
  assert.ok((create.parameters.required as readonly string[]).includes("milestones"));
  assert.ok(TOOLS.some((t) => t.name === "set_milestones"));
  const m = sanitizeMilestones([
    { title: "First $10k", metric: "total", target_value: 10000, due_date: "2027-01-15", reward: "Test drive" },
    { title: "", target_value: 5 },                       // dropped: no title
    { title: "Weird", metric: "hack", target_value: -1 }, // dropped: bad value
    { title: "7-day streak", metric: "streak", target_value: 7, due_date: "soon" },
  ]);
  assert.equal(m.length, 2);
  assert.equal(m[1]!.due_date, null);
  assert.equal(m[0]!.reward, "Test drive");
  assert.equal(validateSetMilestones({ goal_id: "bad", milestones: [] }).ok, false);
  const p = buildSystemPrompt({ name: null, today: "2026-11-26", weekday: "Thursday", goals: [] });
  assert.match(p, /MILESTONES/);
  assert.match(p, /reward/);
});
