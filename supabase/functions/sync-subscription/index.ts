// POST /functions/v1/sync-subscription — called by the app right after a purchase/restore
// (and when RevenueCat's SDK reports a change), so Plus unlocks instantly without waiting
// for the webhook. Safe to call any time: it only mirrors RevenueCat's truth.
import { handler, HttpError, json, requireEnv } from "../_shared/http.ts";
import { adminClient, requireUser, userClient } from "../_shared/supabase.ts";
import { syncPlus } from "../_shared/revenuecat.ts";

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "method_not_allowed");
  const db = userClient(req);
  const user = await requireUser(db);
  try {
    await syncPlus(adminClient(), user.id, requireEnv("REVENUECAT_SECRET_KEY"));
  } catch (e) {
    console.error("sync failed", e);
    throw new HttpError(502, "sync_failed");
  }
  const { data } = await db.rpc("get_plan_status");
  return json(data);
}));
