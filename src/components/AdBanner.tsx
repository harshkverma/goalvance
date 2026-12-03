import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { BannerAd, BannerAdSize } from "react-native-google-mobile-ads";
import { initAds, bannerUnitId } from "@/lib/ads";
import { useTheme } from "@/theme/ThemeProvider";

const requestOptions = { requestNonPersonalizedAdsOnly: true };

export default function AdBanner() {
  const [ready, setReady] = useState(false);
  const t = useTheme();
  const id = bannerUnitId();

  useEffect(() => {
    let active = true;
    if (Platform.OS === "ios" && id) {
      initAds().then((ok) => {
        if (active) setReady(ok);
      });
    }
    return () => { active = false; };
  }, [id]);

  if (Platform.OS !== "ios" || !ready || !id) return null;

  return (
    <View style={[styles.container, {
      backgroundColor: t.colors.background,
      borderTopColor: t.colors.border,
      borderBottomColor: t.colors.border,
    }]}>
      <BannerAd
        unitId={id}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={requestOptions}
        onAdFailedToLoad={(error) => {
          if (__DEV__) console.log("[AdMob] Banner load failed:", error);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    alignItems: "center",
    paddingTop: 12,
    // The existing Coach button protrudes 22 points above the tab bar.
    // Leave an additional 16 points of non-interactive separation.
    paddingBottom: 38,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
