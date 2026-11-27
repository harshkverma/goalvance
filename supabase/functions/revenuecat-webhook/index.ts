// POST /functions/v1/revenuecat-webhook
// RevenueCat dashboard > Integrations > Webhooks: point here with header
// "Authorization: Bearer <REVENUECAT_WEBHOOK_SECRET>". Deploy with --no-verify-jwt.
//
// - Credit packs (consumables): granted from NON_RENEWING_PURCHASE, idempotent by transaction id.
// - Subscriptions: for ANY event we re-sync the customer from RevenueCat's API, which handles
//   renewals, cancellations, refunds, billing issues, grace periods and transfers uniformly.
import { handler, HttpError, json, requireEnv } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { CREDIT_PRODUCTS } from "../_shared/products.ts";
import { syncPlus } from "../_shared/revenuecat.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "method_not_allowed");
  const expected = `Bearer ${requireEnv("REVENUECAT_WEBHOOK_SECRET")}`;
  if (!timingSafeEqual(req.headers.get("Authorization") ?? "", expected)) throw new HttpError(401, "unauthorized");

  const { event } = await req.json();
  if (!event?.type) throw new HttpError(400, "bad_payload");
  if (event.type === "TEST") return json({ ok: true });

  const admin = adminClient();

  // 1) Consumable credit packs
  if (event.type === "NON_RENEWING_PURCHASE" && CREDIT_PRODUCTS[event.product_id]) {
    const userId = String(event.app_user_id ?? "");
    if (UUID_RE.test(userId)) {
      const { error } = await admin.rpc("grant_credits", {
        p_user_id: userId, p_amount: CREDIT_PRODUCTS[event.product_id],
        p_reason: "purchase", p_ref: String(event.transaction_id ?? event.id),
      });
      if (error) { console.error("grant_credits", error); throw new HttpError(500, "grant_failed"); }
    }
  }

  // 2) Subscription state: re-sync every user id the event mentions
  const ids = new Set<string>(
    [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? []),
     ...(event.transferred_from ?? []), ...(event.transferred_to ?? [])]
      .filter((x): x is string => typeof x === "string" && UUID_RE.test(x)),
  );
  const secret = requireEnv("REVENUECAT_SECRET_KEY");
  for (const id of ids) {
    try {
      await syncPlus(admin, id, secret);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("profile not found")) continue;          // deleted account
      console.error("sync failed", id, msg);
      throw new HttpError(500, "sync_failed");                  // non-2xx -> RevenueCat retries
    }
  }
  return json({ ok: true, synced: ids.size });
}));

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}
