// RevenueCat -> Goalvance Plus state. We always re-read the customer from RevenueCat's REST API
// (GET /v1/subscribers/{app_user_id}) instead of interpreting individual webhook events, so
// out-of-order or missed webhooks can never leave a user with the wrong plan.

export const PLUS_ENTITLEMENT = "plus";

export type PlusState = {
  expiresAt: string | null;     // ISO, "infinity" for lifetime, null if never/not entitled
  product: string | null;
  willRenew: boolean;
  periodType: string | null;    // normal | trial | intro
  store: string | null;
};

type Subscriber = {
  entitlements?: Record<string, { expires_date: string | null; grace_period_expires_date?: string | null; product_identifier: string }>;
  subscriptions?: Record<string, {
    expires_date?: string | null; unsubscribe_detected_at?: string | null; billing_issues_detected_at?: string | null;
    refunded_at?: string | null; period_type?: string | null; store?: string | null;
  }>;
};

/** Pure: derive Plus state from a RevenueCat subscriber payload. */
export function parsePlusState(subscriber: Subscriber, entitlement = PLUS_ENTITLEMENT): PlusState {
  const ent = subscriber.entitlements?.[entitlement];
  if (!ent) return { expiresAt: null, product: null, willRenew: false, periodType: null, store: null };

  // Play products can appear as "productId:basePlanId"; subscriptions may be keyed by either form.
  const subs = subscriber.subscriptions ?? {};
  const sub = subs[ent.product_identifier] ?? subs[ent.product_identifier.split(":")[0]!];
  const dates = [ent.expires_date, ent.grace_period_expires_date].filter((d): d is string => !!d);
  const expiresAt = ent.expires_date === null
    ? "infinity" // lifetime / non-expiring grant
    : new Date(Math.max(...dates.map((d) => Date.parse(d)))).toISOString();

  return {
    expiresAt,
    product: ent.product_identifier,
    willRenew: !!sub && !sub.unsubscribe_detected_at && !sub.billing_issues_detected_at && !sub.refunded_at,
    periodType: sub?.period_type ?? null,
    store: sub?.store ?? null,
  };
}

export async function fetchSubscriber(appUserId: string, secretKey: string, fetchImpl: typeof fetch = fetch): Promise<Subscriber> {
  const res = await fetchImpl(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`RevenueCat ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json() as { subscriber: Subscriber };
  return body.subscriber;
}

/** Fetches the customer from RevenueCat and writes their Plus state via the service-role RPC. */
// deno-lint-ignore no-explicit-any
export async function syncPlus(admin: any, userId: string, secretKey: string): Promise<PlusState> {
  const state = parsePlusState(await fetchSubscriber(userId, secretKey));
  const { error } = await admin.rpc("apply_subscription", {
    p_user_id: userId, p_expires_at: state.expiresAt, p_product: state.product,
    p_will_renew: state.willRenew, p_period_type: state.periodType, p_store: state.store,
  });
  if (error) throw new Error(`apply_subscription: ${error.message}`);
  return state;
}
