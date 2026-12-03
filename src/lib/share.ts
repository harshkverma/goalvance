import type { ComponentRef } from "react";
// Captures a share card and sends it to a specific app (Instagram/Facebook Stories, WhatsApp)
// or the system share sheet; can also save it to Photos.
import type { RefObject } from "react";
import { PixelRatio, Platform, type View } from "react-native";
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

export async function shareTo(target: Target, uri: string, message: string) {
  const fileUrl = uri.startsWith("file://") ? uri : `file://${uri}`;
  try {
    if (target === "instagram" && env.facebookAppId) {
      await Share.shareSingle({
        social: Share.Social.INSTAGRAM_STORIES, appId: env.facebookAppId, backgroundImage: fileUrl,
        backgroundTopColor: "#06061A", backgroundBottomColor: "#4338CA", attributionURL: env.shareUrl,
      } as any);
      return;
    }
    if (target === "facebook" && env.facebookAppId) {
      await Share.shareSingle({
        social: Share.Social.FACEBOOK_STORIES, appId: env.facebookAppId, backgroundImage: fileUrl, attributionURL: env.shareUrl,
      } as any);
      return;
    }
    if (target === "whatsapp") {
      await Share.shareSingle({ social: Share.Social.WHATSAPP, url: fileUrl, type: "image/png", message } as any);
      return;
    }
  } catch (e: any) {
    // App not installed or user cancelled → fall through to the system sheet (unless a plain cancel).
    if (String(e?.message ?? e).toLowerCase().includes("cancel")) return;
  }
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
