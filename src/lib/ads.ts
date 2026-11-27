import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import mobileAds, { AdEventType, AdsConsent, RewardedAd, RewardedAdEventType, TestIds } from "react-native-google-mobile-ads";
import { env } from "./env";

let initialized: Promise<unknown> | null = null;
/**
 * Shows Google's UMP consent form where required (EEA/UK/CH, US states), then initializes
 * the SDK. Only called when the user opens the store, so ads never load on app start.
 */
export function initAds() {
  initialized ??= (async () => {
    try {
      const consent = await AdsConsent.gatherConsent();
      if (!consent.canRequestAds) return;
    } catch (e) {
      console.warn("UMP consent failed; continuing with non-personalized defaults", e);
    }
    await mobileAds().initialize();
  })();
  return initialized;
}

const unitId = () =>
  __DEV__ ? TestIds.REWARDED : (Platform.OS === "ios" ? env.admobRewardedIos : env.admobRewardedAndroid) || TestIds.REWARDED;

type Status = "loading" | "ready" | "showing" | "error";

/**
 * Rewarded ad with Server-Side Verification: Google calls our `ad-reward` edge function
 * with a signed callback containing `userId`, and the server grants credits. The client
 * never grants credits itself; it only refreshes the balance afterwards.
 */
export function useRewardedAd(userId: string, onEarned: () => void) {
  const [status, setStatus] = useState<Status>("loading");
  const adRef = useRef<RewardedAd | null>(null);
  const earnedRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const onEarnedRef = useRef(onEarned);
  onEarnedRef.current = onEarned;

  const load = useCallback(() => {
    cleanupRef.current?.();
    setStatus("loading");
    const ad = RewardedAd.createForAdRequest(unitId(), {
      serverSideVerificationOptions: { userId, customData: "credits" },
    });
    adRef.current = ad;
    const subs = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => setStatus("ready")),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => { earnedRef.current = true; }),
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        if (earnedRef.current) onEarnedRef.current();
        earnedRef.current = false;
        load(); // preload the next one
      }),
      ad.addAdEventListener(AdEventType.ERROR, () => setStatus("error")),
    ];
    cleanupRef.current = () => subs.forEach((unsub) => unsub());
    ad.load();
  }, [userId]);

  useEffect(() => {
    let alive = true;
    initAds().then(() => alive && load());
    return () => { alive = false; cleanupRef.current?.(); cleanupRef.current = null; };
  }, [load]);

  const show = useCallback(() => {
    const ad = adRef.current;
    if (status !== "ready" || !ad) return false;
    setStatus("showing");
    ad.show();
    return true;
  }, [status]);

  return { status, show, retry: load };
}
