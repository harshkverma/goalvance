import { handler, json } from "../_shared/http.ts";
import { adminClient } from "../_shared/supabase.ts";
import { loadKeys, verifySsv } from "../_shared/admob-ssv.ts";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(handler(async (req) => {
  const url = new URL(req.url);

  console.info("[AdMob SSV] Callback received", {
    method: req.method,
    hasSignature: url.searchParams.has("signature"),
    hasUserId: url.searchParams.has("user_id"),
    adUnit: url.searchParams.get("ad_unit"),
    timestamp: url.searchParams.get("timestamp"),
    keyId: url.searchParams.get("key_id"),
  });

  if (req.method !== "GET") {
    return json({ error: "method_not_allowed" }, 405);
  }

  if (!url.searchParams.has("signature")) {
    console.info("[AdMob SSV] Unsigned request");
    return json({ ok: true });
  }

  let payload;

  try {
    payload = await verifySsv(url, await loadKeys());
    console.info("[AdMob SSV] Signature verified");
  } catch (err) {
    console.error(
      "[AdMob SSV] Verification failed:",
      (err as Error).message,
    );

    return json({ error: "invalid" }, 400);
  }

  // Accept signed AdMob console verification requests.
  // Never grant AI credits for these test callbacks.
  if (
    payload.adUnit === "1234567890" &&
    payload.userId === "00000000-0000-4000-8000-000000000001"
  ) {
    console.info("[AdMob SSV] Test callback verified");

    return json({
      ok: true,
      test: true,
      granted: false,
    });
  }

  // Google SSV may use only the numeric ad unit identifier.
  const normalizeUnit = (id: string) =>
    id.trim().split("/").pop() ?? "";

  const allowedUnits = (
    Deno.env.get("ADMOB_REWARDED_AD_UNITS") ?? ""
  )
    .split(",")
    .map(normalizeUnit)
    .filter(Boolean);

  if (!allowedUnits.length) {
    console.error("[AdMob SSV] Allowed ad units not configured");

    return json({ error: "configuration_error" }, 503);
  }

  if (!allowedUnits.includes(normalizeUnit(payload.adUnit))) {
    console.error("[AdMob SSV] Unknown ad unit", {
      received: payload.adUnit,
      allowed: allowedUnits,
    });

    return json({ error: "unknown_ad_unit" }, 400);
  }

  if (!UUID_RE.test(payload.userId) || !payload.transactionId) {
    console.error("[AdMob SSV] Invalid callback parameters", {
      validUserId: UUID_RE.test(payload.userId),
      hasTransactionId: !!payload.transactionId,
    });

    return json({ error: "invalid_user" }, 400);
  }

  const { data, error } = await adminClient().rpc(
    "grant_ad_reward",
    {
      p_user_id: payload.userId,
      p_transaction_id: payload.transactionId,
    },
  );

  if (error) {
    console.error("[AdMob SSV] Reward grant failed", error);

    return json({ ok: false }, 500);
  }

  console.info("[AdMob SSV] Callback completed", {
    granted: data !== null,
  });

  return json({
    ok: true,
    granted: data !== null,
  });
}));