// Public, build-time env (EXPO_PUBLIC_* is inlined by Metro). Never put secrets here.
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
  return value;
}

export const env = {
  supabaseUrl: required("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: required("EXPO_PUBLIC_SUPABASE_ANON_KEY", process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "",
  googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "",
  revenueCatIos: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? "",
  revenueCatAndroid: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? "",
  admobRewardedIos: process.env.EXPO_PUBLIC_ADMOB_REWARDED_IOS ?? "",
  admobRewardedAndroid: process.env.EXPO_PUBLIC_ADMOB_REWARDED_ANDROID ?? "",
  admobBannerIos: process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS ?? "",
  privacyUrl: process.env.EXPO_PUBLIC_PRIVACY_URL ?? "https://goalvance.co/privacy",
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL ?? "https://goalvance.co/terms",
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? "support@goalvance.co",
  appStoreId: process.env.EXPO_PUBLIC_APP_STORE_ID ?? "",
  playPackage: process.env.EXPO_PUBLIC_PLAY_PACKAGE ?? "com.goalvance.app",
  /** Link encoded in share-card QR codes: a smart landing page that redirects to the right store. */
  shareUrl: process.env.EXPO_PUBLIC_SHARE_URL ?? "https://goalvance.co",
  /** Meta app id (same as Facebook Login) — required for Instagram/Facebook Stories sharing. */
  facebookAppId: process.env.EXPO_PUBLIC_FACEBOOK_APP_ID ?? "",
  enablePurchases: process.env.EXPO_PUBLIC_ENABLE_PURCHASES === "true",
};
