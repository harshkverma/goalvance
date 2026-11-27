// GET /functions/v1/ad-reward?...  — AdMob SSV callback (called by Google, not the app).
// Configure this URL in AdMob > Rewarded ad unit > Server-side verification.
// Deploy with --no-verify-jwt (Google does not send a Supabase JWT).
// The app sets ServerSideVerificationOptions.userId = Supabase user id.
import { handler, json } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { loadKeys, verifySsv } from "../_shared/admob-ssv.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(handler(async (req) => {
  const url = new URL(req.url);

  // AdMob sends an unsigned ping when you click "Verify URL" in the console.
  if (!url.searchParams.has("signature")) return json({ ok: true });

  let payload;
  try {
    payload = await verifySsv(url, await loadKeys());
  } catch (err) {
    console.warn("ssv rejected:", (err as Error).message);
    return json({ error: "invalid" }, 400);
  }

  const allowedUnits = (Deno.env.get("ADMOB_REWARDED_AD_UNITS") ?? "").split(",").filter(Boolean);
  if (allowedUnits.length && !allowedUnits.includes(payload.adUnit)) {
    return json({ error: "unknown_ad_unit" }, 400);
  }
  if (!UUID_RE.test(payload.userId) || !payload.transactionId) return json({ error: "invalid_user" }, 400);

  const { data, error } = await adminClient().rpc("grant_ad_reward", {
    p_user_id: payload.userId, p_transaction_id: payload.transactionId,
  });
  if (error) {
    console.error("grant_ad_reward failed", error);
    // 200 so AdMob doesn't retry forever for a deleted user; real DB errors are logged.
    return json({ ok: false });
  }
  // data === null means daily cap reached or duplicate transaction: still 200 (idempotent).
  return json({ ok: true, granted: data !== null });
}));
