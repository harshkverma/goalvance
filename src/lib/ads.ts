import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import mobileAds, { AdEventType, AdsConsent, AdsConsentStatus, RewardedAd, RewardedAdEventType, TestIds } from "react-native-google-mobile-ads";
import { env } from "./env";

let initialized: Promise<boolean> | null = null;

export function initAds(): Promise<boolean> {
  initialized ??= (async () => {
    // Google's consent (UMP) lookup fails when no privacy message is published in AdMob and always
    // fails with Google's test app ID, which silently disabled every ad. Only a user who must answer a
    // consent form and hasn't (status REQUIRED) blocks ads; we request non-personalized ads regardless.
    let canRequest = false;
    try {
      canRequest = (await AdsConsent.gatherConsent()).canRequestAds;
    } catch (error) {
      if (__DEV__) console.log("[AdMob] Consent lookup failed:", error);
    }
    if (!canRequest) {
      try {
        const info = await AdsConsent.getConsentInfo();
        canRequest = info.canRequestAds || info.status !== AdsConsentStatus.REQUIRED;
      } catch {
        canRequest = __DEV__;
      }
    }
    if (!canRequest) return false;
    try {
      await mobileAds().initialize();
      return true;
    } catch (error) {
      if (__DEV__) console.log("[AdMob] Initialization failed:", error);
      return false;
    }
  })().then((ready) => {
    if (!ready) initialized = null;
    return ready;
  });

  return initialized;
}

const unitId = () =>
  __DEV__
    ? TestIds.REWARDED
    : Platform.OS === "ios"
      ? env.admobRewardedIos
      : env.admobRewardedAndroid;

export const bannerUnitId = () =>
  __DEV__
    ? TestIds.BANNER
    : Platform.OS === "ios"
      ? env.admobBannerIos
      : "";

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
    cleanupRef.current = null;
    adRef.current = null;
    earnedRef.current = false;
    setStatus("loading");

    const id = unitId();
    if (!id || !userId) {
      setStatus("error");
      return;
    }

    const ad = RewardedAd.createForAdRequest(id, {
      requestNonPersonalizedAdsOnly: true,
      serverSideVerificationOptions: {
        userId,
        customData: "credits",
      },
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
    initAds().then((ready) => {
      if (!alive) return;

      if (ready) {
        load();
      } else {
        setStatus("error");
      }
    });
    return () => {
      alive = false;
      cleanupRef.current?.();
      cleanupRef.current = null;
      adRef.current = null;
      earnedRef.current = false;
    };
  }, [load]);

  const show = useCallback(() => {
    const ad = adRef.current;
    if (status !== "ready" || !ad) return false;
    setStatus("showing");
    ad.show().catch((error) => {
      if (adRef.current !== ad) return;
      if (__DEV__) console.log("[AdMob] Rewarded show failed:", error);
      setStatus("error");
    });
    return true;
  }, [status]);

  const retry = useCallback(async () => {
    setStatus("loading");

    const ready = await initAds();

    if (ready) {
      load();
    } else {
      setStatus("error");
    }
  }, [load]);

  return { status, show, retry };
}
