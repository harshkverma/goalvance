import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { supabase } from "./supabase";

/** Picks a photo, crops/resizes it to 512px JPEG, uploads to avatars/{uid}/, returns its public URL. */
export async function pickAndUploadAvatar(userId: string): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error("Allow photo access in Settings to choose a profile photo.");
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9,
  });
  if (res.canceled || !res.assets[0]) return null;

  const ctx = ImageManipulator.manipulate(res.assets[0].uri);
  ctx.resize({ width: 512, height: 512 });
  const image = await ctx.renderAsync();
  const out = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });

  const body = await (await fetch(out.uri)).arrayBuffer();
  const path = `${userId}/avatar-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(path, body, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;

  // Clean up older avatars so storage doesn't grow.
  const { data: existing } = await supabase.storage.from("avatars").list(userId);
  const stale = (existing ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== path);
  if (stale.length) await supabase.storage.from("avatars").remove(stale);

  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}

export async function removeAvatar(userId: string) {
  const { data } = await supabase.storage.from("avatars").list(userId);
  if (data?.length) await supabase.storage.from("avatars").remove(data.map((f) => `${userId}/${f.name}`));
}
