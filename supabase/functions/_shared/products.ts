// Consumable credit packs: store product id -> credits granted per purchase.
// Keep in sync with App Store Connect / Google Play Console and the RevenueCat offering.
// (Goalvance Plus subscriptions are handled through the "plus" entitlement, not this table.)
export const CREDIT_PRODUCTS: Record<string, number> = {
  "goalvance_credits_50": 50,
  "goalvance_credits_150": 150,
  "goalvance_credits_500": 500,
};
