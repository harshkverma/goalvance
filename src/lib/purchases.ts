import { Linking, Platform } from "react-native";
import Purchases, { LOG_LEVEL, PACKAGE_TYPE, type CustomerInfo, type PurchasesPackage } from "react-native-purchases";
import { env } from "./env";

export const PLUS_ENTITLEMENT = "plus";
/** RevenueCat offering holding consumable credit packs (the "current" offering holds Plus plans). */
export const CREDITS_OFFERING = "credits";

let configured = false;

/** RevenueCat handles StoreKit/Play Billing; our backend mirrors entitlements server-side. */
export function configurePurchases() {
  if (!env.enablePurchases || configured) return;
  const apiKey = Platform.OS === "ios" ? env.revenueCatIos : env.revenueCatAndroid;
  if (!apiKey) return;
  if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.WARN);
  Purchases.setLogHandler((level, message) => {
    if (__DEV__) {
      console.log(`[RevenueCat][${level}] ${message}`);
    }
  });
  Purchases.configure({ apiKey });
  configured = true;
}
export const purchasesReady = () => configured;

/** appUserID = Supabase user id, so webhooks and server sync map to the right account. */
export async function identifyPurchases(userId: string) {
  configurePurchases();
  if (!configured) return;
  await Purchases.logIn(userId);
}

export async function resetPurchases() {
  if (!configured) return;

  try {
    if (!(await Purchases.isAnonymous())) {
      await Purchases.logOut();
    }
  } catch (error) {
    if (__DEV__) {
      console.log("[RevenueCat] Logout failed:", error);
    }
  }
}

export type PlusPackages = { annual: PurchasesPackage | null; monthly: PurchasesPackage | null };

export async function getPlusPackages(): Promise<PlusPackages> {
  configurePurchases();
  if (!configured) return { annual: null, monthly: null };
  const offerings = await Purchases.getOfferings();
  const pkgs = offerings.current?.availablePackages ?? [];
  return {
    annual: pkgs.find((p) => p.packageType === PACKAGE_TYPE.ANNUAL) ?? null,
    monthly: pkgs.find((p) => p.packageType === PACKAGE_TYPE.MONTHLY) ?? null,
  };
}

export async function getCreditPackages(): Promise<PurchasesPackage[]> {
  configurePurchases();
  if (!configured) return [];
  const offerings = await Purchases.getOfferings();
  return offerings.all[CREDITS_OFFERING]?.availablePackages ?? [];
}

export type PurchaseResult = { status: "purchased"; customerInfo: CustomerInfo } | { status: "cancelled" };

export async function purchasePackage(pkg: PurchasesPackage): Promise<PurchaseResult> {
  if (!env.enablePurchases || !configured) {
    throw new Error("Purchases are currently disabled.");
  }
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    return { status: "purchased", customerInfo };
  } catch (e: any) {
    if (e?.userCancelled) return { status: "cancelled" };
    throw e;
  }
}

export async function restorePurchases(): Promise<boolean> {
  configurePurchases();
  if (!configured) return false;
  const info = await Purchases.restorePurchases();
  return !!info.entitlements.active[PLUS_ENTITLEMENT];
}

export const hasPlus = (info: CustomerInfo) => !!info.entitlements.active[PLUS_ENTITLEMENT];

export function onCustomerInfoChange(cb: (info: CustomerInfo) => void): () => void {
  if (!configured) return () => {};
  Purchases.addCustomerInfoUpdateListener(cb);
  return () => Purchases.removeCustomerInfoUpdateListener(cb);
}

/** Opens the store's subscription management (cancel / change plan). */
export async function openManageSubscriptions() {
  if (!env.enablePurchases) return;
  let url: string | null = null;
  if (configured) {
    try { url = (await Purchases.getCustomerInfo()).managementURL; } catch { /* fall through */ }
  }
  url ??= Platform.OS === "ios"
    ? "https://apps.apple.com/account/subscriptions"
    : `https://play.google.com/store/account/subscriptions?package=${env.playPackage}`;
  await Linking.openURL(url);
}

/** Credits per consumable product (display only; the server table is authoritative). */
export const CREDITS_BY_PRODUCT: Record<string, number> = {
  goalvance_credits_50: 50,
  goalvance_credits_150: 150,
  goalvance_credits_500: 500,
};

// ---------- Price formatting helpers ----------
export function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/** "7-day", "1-week", "1-month" from an intro offer, if it is a free trial. */
export function freeTrialLabel(pkg: PurchasesPackage | null): string | null {
  const intro = pkg?.product.introPrice;
  if (!intro || intro.price > 0) return null;
  const unit = String(intro.periodUnit).toLowerCase();
  const n = intro.periodNumberOfUnits;
  if (unit === "day") return `${n}-day`;
  if (unit === "week") return n === 1 ? "7-day" : `${n}-week`;
  if (unit === "month") return `${n}-month`;
  return null;
}

/** "7 days", "1 week", "1 month" for fine print. */
export function freeTrialPhrase(pkg: PurchasesPackage | null): string | null {
  const intro = pkg?.product.introPrice;
  if (!intro || intro.price > 0) return null;
  const n = intro.periodNumberOfUnits;
  const unit = String(intro.periodUnit).toLowerCase();
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
