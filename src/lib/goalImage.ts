import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { supabase } from "./supabase";

/** Lets the user pick a photo for a goal (e.g. the car they're saving for); returns its public URL. */
export async function pickGoalImage(userId: string): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error("Allow photo access in Settings to use a photo for your goal.");
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
  if (res.canceled || !res.assets[0]) return null;

  const ctx = ImageManipulator.manipulate(res.assets[0].uri);
  ctx.resize({ width: 640, height: 640 });
  const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
  const body = await (await fetch(out.uri)).arrayBuffer();
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from("goal-images").upload(path, body, { contentType: "image/jpeg" });
  if (error) throw error;
  return supabase.storage.from("goal-images").getPublicUrl(path).data.publicUrl;
}

/** Best-effort cleanup when a photo is replaced or removed. */
export async function deleteGoalImage(url: string | null | undefined) {
  if (!url) return;
  const marker = "/goal-images/";
  const i = url.indexOf(marker);
  if (i < 0) return;
  await supabase.storage.from("goal-images").remove([url.slice(i + marker.length)]).catch(() => {});
}
