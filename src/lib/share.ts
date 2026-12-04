import type { ComponentRef } from "react";
// Captures a share card and sends it to a specific app (Instagram/Facebook Stories, WhatsApp)
// or the system share sheet; can also save it to Photos.
import type { RefObject } from "react";
import { Linking, PixelRatio, Platform, type View } from "react-native";
import { captureRef } from "react-native-view-shot";
import Share from "react-native-share";
import * as MediaLibrary from "expo-media-library/legacy";
import { CARD_H, CARD_W } from "@/components/share/ShareCards";
import { env } from "./env";

export type Target = "instagram" | "whatsapp" | "facebook" | "more";

/** 1080x1920 PNG regardless of device density. */
export async function captureCard(ref: RefObject<ComponentRef<typeof View> | null>): Promise<string> {
  const scale = 1080 / CARD_W;
  return captureRef(ref, {
    format: "png", quality: 1, result: "tmpfile",
    width: (CARD_W * scale) / PixelRatio.get(), height: (CARD_H * scale) / PixelRatio.get(),
  });
}

const APP: Record<Exclude<Target, "more">, { name: string; scheme: string }> = {
  instagram: { name: "Instagram", scheme: "instagram-stories://" },
  facebook: { name: "Facebook", scheme: "facebook-stories://" },
  whatsapp: { name: "WhatsApp", scheme: "whatsapp://" },
};

/** True if the app is installed (its scheme is listed in LSApplicationQueriesSchemes in app.config.ts). */
async function isInstalled(scheme: string) {
  // Android 11+ hides other apps from canOpenURL without <queries>; there react-native-share itself
  // reports a missing app (and we fall back below), so only check on iOS.
  if (Platform.OS !== "ios") return true;
  try { return await Linking.canOpenURL(scheme); } catch { return false; }
}

/**
 * Shares the card to one app, falling back to the system share sheet when that isn't possible.
 * Calls `notify` with a short note before falling back (e.g. "WhatsApp isn't installed").
 * Never sends people to the App Store: react-native-share does that for WhatsApp when it's missing.
 */
export async function shareTo(target: Target, uri: string, message: string, notify?: (note: string) => void): Promise<void> {
  const fileUrl = uri.startsWith("file://") ? uri : `file://${uri}`;
  let note: string | null = null;
  if (target !== "more") {
    const app = APP[target];
    const storiesNeedAppId = target !== "whatsapp" && !env.facebookAppId;
    if (!(await isInstalled(app.scheme))) {
      note = `${app.name} isn't installed on this device`;
    } else if (storiesNeedAppId) {
      // Meta requires an App ID for direct Stories sharing; the share sheet still offers the app.
      if (__DEV__) console.log("[share] EXPO_PUBLIC_FACEBOOK_APP_ID is not set; using the share sheet for", app.name);
    } else {
      try {
        if (target === "instagram") {
          await Share.shareSingle({
            social: Share.Social.INSTAGRAM_STORIES, appId: env.facebookAppId, backgroundImage: fileUrl,
            backgroundTopColor: "#06061A", backgroundBottomColor: "#4338CA", attributionURL: env.shareUrl,
          } as any);
        } else if (target === "facebook") {
          await Share.shareSingle({
            social: Share.Social.FACEBOOK_STORIES, appId: env.facebookAppId, backgroundImage: fileUrl, attributionURL: env.shareUrl,
          } as any);
        } else {
          await Share.shareSingle({ social: Share.Social.WHATSAPP, url: fileUrl, type: "image/png", message } as any);
        }
        return;
      } catch (e: any) {
        if (String(e?.message ?? e).toLowerCase().includes("cancel")) return;
        // Any other failure: fall through to the share sheet.
      }
    }
  }
  if (note) notify?.(note);
  await Share.open({ url: fileUrl, type: "image/png", message, failOnCancel: false });
}

export async function saveToPhotos(uri: string): Promise<boolean> {
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) return false;
  await MediaLibrary.saveToLibraryAsync(Platform.OS === "android" && !uri.startsWith("file://") ? `file://${uri}` : uri);
  return true;
}

export function shareMessage(kind: "streak" | "completed" | "badge", detail: string) {
  const tail = `Track yours with Goalvance: ${env.shareUrl}`;
  if (kind === "streak") return `🔥 ${detail} on Goalvance! ${tail}`;
  if (kind === "completed") return `🏆 Goal achieved: ${detail}! ${tail}`;
  return `🏅 I just unlocked "${detail}" on Goalvance! ${tail}`;
}
