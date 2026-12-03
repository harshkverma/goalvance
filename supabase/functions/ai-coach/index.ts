// POST /functions/v1/ai-coach   { message: string }
// Charges 1 credit per message (refunded on failure), runs the coach with tools
// that act on the user's data under RLS, persists the exchange, returns actions.
import { handler, HttpError, json, requireEnv } from "../_shared/http.ts";
import { adminClient, requireUser, userClient } from "../_shared/supabase.ts";
import {
  buildSystemPrompt, type GoalSummary, TOOLS,
  sanitizeMilestones, validateCreateGoal, validateLogProgress, validateSetMilestones, validateUpdateGoal,
} from "../_shared/coach.ts";
import { type InputItem, OpenAIError, runAgent } from "../_shared/openai.ts";

const COST_PER_MESSAGE = 1;
const HISTORY_LIMIT = 40;          // prior messages sent as context
const MAX_MESSAGE_CHARS = 2000;
const RATE_LIMIT_PER_MINUTE = 8;

const GOAL_COLUMNS =
  "id,title,kind,unit,period,period_target,target_value,start_value,progress_total,current_streak,status,deadline";

type Action =
  | { type: "goal_created"; goal: unknown }
  | { type: "goal_updated"; goal: unknown }
  | { type: "progress_logged"; goal: unknown; new_badges: unknown[]; new_milestones: unknown[] };

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "method_not_allowed");
  const db = userClient(req);
  const user = await requireUser(db);
  const admin = adminClient();

  const body = await req.json().catch(() => ({}));
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) throw new HttpError(400, "empty_message");
  if (message.length > MAX_MESSAGE_CHARS) throw new HttpError(400, "message_too_long");

  // --- Rate limit (cheap, DB-backed; good enough at this scale) -------------
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin.from("chat_messages").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("role", "user").gte("created_at", since);
  if ((count ?? 0) >= RATE_LIMIT_PER_MINUTE) throw new HttpError(429, "rate_limited");

  // --- Global monthly AI budget (protects the business from runaway costs) ---
  const { data: budget } = await admin.rpc("ai_budget_status");
  if (budget && budget.ok === false) throw new HttpError(503, "ai_paused");

  // --- Reserve credits up front ---------------------------------------------
  const requestId = crypto.randomUUID();
  const { error: spendErr } = await admin.rpc("spend_credits", {
    p_user_id: user.id, p_amount: COST_PER_MESSAGE, p_ref: requestId,
  });
  if (spendErr) {
    if (spendErr.message.includes("insufficient_credits")) throw new HttpError(402, "insufficient_credits");
    throw spendErr;
  }

  try {
    // --- Context -------------------------------------------------------------
    const [{ data: profile }, { data: goals }, { data: history, error: historyError }, { data: plan }] = await Promise.all([
      db.from("profiles").select("display_name,timezone,interests").eq("id", user.id).single(),
      db.from("goals").select(`${GOAL_COLUMNS},goal_milestones(title,metric,target_value,reached_at,due_date,position)`)
        .in("status", ["active", "paused"]).order("created_at"),
      db.from("chat_messages").select("role,content,created_at,id").eq("user_id", user.id)
        .order("created_at", { ascending: false }).order("role", { ascending: true }).order("id", { ascending: false }).limit(HISTORY_LIMIT),
      db.rpc("get_plan_status"),
    ]);
    if (historyError) {
      console.error("Coach history read failed", historyError.code, historyError.message);
      throw new HttpError(503, "coach_history_unavailable");
    }
    console.info("Coach history loaded", { messages: history?.length ?? 0 });
    const tz = profile?.timezone ?? "UTC";
    const now = new Date();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now); // YYYY-MM-DD
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(now);

    const input: InputItem[] = [
      ...(history ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      { role: "user", content: message },
    ];

    // --- Tools act as the user (RLS enforced) --------------------------------
    const actions: Action[] = [];
    const execute = async (name: string, args: Record<string, unknown>) => {
      switch (name) {
        case "create_goal": {
          const v = validateCreateGoal(args);
          if (!v.ok) return { error: v.error };
          const { data, error } = await db.from("goals").insert(v.value).select("*").single();
          if (error) return { error: error.message };
          const milestones = sanitizeMilestones(args.milestones);
          if (milestones.length) {
            const { error: mErr } = await db.rpc("replace_milestones", { p_goal_id: data.id, p_items: milestones });
            if (mErr) console.warn("milestones", mErr.message);
          }
          actions.push({ type: "goal_created", goal: data });
          return { ok: true, goal_id: data.id, milestones: milestones.length };
        }
        case "update_goal": {
          const v = validateUpdateGoal(args);
          if (!v.ok) return { error: v.error };
          const { data, error } = await db.from("goals").update(v.value.patch).eq("id", v.value.id).select("*").single();
          if (error) return { error: error.message };
          actions.push({ type: "goal_updated", goal: data });
          return { ok: true };
        }
        case "set_milestones": {
          const v = validateSetMilestones(args);
          if (!v.ok) return { error: v.error };
          const { error } = await db.rpc("replace_milestones", { p_goal_id: v.value.goal_id, p_items: v.value.milestones });
          if (error) return { error: error.message };
          const { data: goal } = await db.from("goals").select("*").eq("id", v.value.goal_id).single();
          if (goal) actions.push({ type: "goal_updated", goal });
          return { ok: true, count: v.value.milestones.length };
        }
        case "log_progress": {
          const v = validateLogProgress(args);
          if (!v.ok) return { error: v.error };
          const { data, error } = await db.rpc("log_check_in", {
            p_goal_id: v.value.goal_id, p_amount: v.value.amount, p_local_date: v.value.date, p_note: v.value.note,
          });
          if (error) return { error: error.message };
          actions.push({ type: "progress_logged", goal: data.goal, new_badges: data.new_badges, new_milestones: data.new_milestones });
          return {
            ok: true,
            milestones_reached: (data.new_milestones as { title: string; reward: string | null }[]).map((m) => ({ title: m.title, reward: m.reward })),
            next_milestone: data.next_milestone ? { title: data.next_milestone.title, reward: data.next_milestone.reward } : null,
            current_streak: data.goal.current_streak,
            progress_total: data.goal.progress_total,
            new_badges: (data.new_badges as { name: string }[]).map((b) => b.name),
          };
        }
        default:
          return { error: `unknown tool ${name}` };
      }
    };

    const result = await runAgent({
      apiKey: requireEnv("OPENAI_API_KEY"),
      model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4.1-mini",
      instructions: buildSystemPrompt({
        name: profile?.display_name ?? null, today, weekday, goals: (goals ?? []).map(toSummary),
        plan: plan ? { isPlus: plan.is_plus, goalLimit: plan.goal_limit, activeGoals: plan.active_goals } : undefined,
        interests: profile?.interests ?? [],
      }),
      input,
      tools: TOOLS,
      execute,
      user: await sha256(user.id),
    });

    await admin.rpc("record_ai_usage", { p_input: result.usage.input_tokens, p_output: result.usage.output_tokens });

    let reply = result.text ||
      (actions.length ? "Done! You can see it on your Goals page." : "Sorry, I couldn't come up with a reply. Try again?");

    const savedAt = Date.now();

    const { error: saveError } = await admin
      .from("chat_messages")
      .insert([
        {
          user_id: user.id,
          role: "user",
          content: message,
          created_at: new Date(savedAt).toISOString(),
          meta: {},
        },
        {
          user_id: user.id,
          role: "assistant",
          content: reply.slice(0, 8000),
          created_at: new Date(savedAt + 1).toISOString(),
          meta: {
            actions: actions.map((a) => ({
              type: a.type,
              goal_id: (a.goal as { id: string })?.id,
            })),
            usage: result.usage,
            request_id: requestId,
          },
        },
      ]);

    if (saveError) {
      console.error("Coach history write failed", saveError.code, saveError.message);
      // If tools already changed data, do not invite a blind retry of the same action.
      if (!actions.length) throw new HttpError(503, "coach_history_unavailable");
      reply += "\nYour goal changes were saved, but this chat could not be saved. Check your Goals page before retrying.";
    }
    const { data: balance } = await db.rpc("get_credit_balance");
    return json({ reply, actions, credits: balance });
  } catch (err) {
    await admin.rpc("refund_credits", { p_user_id: user.id, p_ref: requestId });
    if (err instanceof OpenAIError) {
      console.error(err.message);
      throw new HttpError(err.status === 429 ? 503 : 502, "ai_unavailable");
    }
    throw err;
  }
}));

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// deno-lint-ignore no-explicit-any
function toSummary(g: any): GoalSummary {
  const { goal_milestones, ...rest } = g;
  return {
    ...rest,
    milestones: ((goal_milestones ?? []) as { title: string; metric: string; target_value: number; reached_at: string | null; due_date: string | null; position: number }[])
      .sort((a, b) => a.position - b.position)
      .map((m) => ({ title: m.title, metric: m.metric, target_value: Number(m.target_value), reached: !!m.reached_at, due_date: m.due_date })),
  };
}
