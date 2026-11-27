// Bottom-sheet picker: curated emoji by category, any emoji via keyboard, or a photo.
import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { haptics } from "@/lib/haptics";
import { Button, PressableScale, Text, TextField } from "./ui";

export const EMOJI_GROUPS: { title: string; emoji: string[] }[] = [
  { title: "Fitness", emoji: ["🏋️", "🏃", "🚴", "🏊", "🧘", "🥊", "⚽", "🏀", "🎾", "🧗", "⛰️", "🚶", "🤸", "💪", "🏆", "🥇"] },
  { title: "Health & mind", emoji: ["🧠", "😴", "💧", "🥗", "🍎", "🥦", "🚭", "🍷", "☕", "🦷", "💊", "❤️", "🌿", "🙏", "📵", "🌅"] },
  { title: "Learn & work", emoji: ["📚", "📖", "✍️", "🎓", "💻", "🧑‍💻", "🗣️", "🌍", "🎯", "📈", "💼", "🧪", "🎨", "🎸", "🎹", "📷"] },
  { title: "Money & things", emoji: ["💰", "💵", "🏦", "📊", "🏡", "🚗", "🏍️", "✈️", "🏝️", "💍", "📱", "⌚", "🎮", "👟", "🛋️", "🎁"] },
  { title: "Life", emoji: ["👨‍👩‍👧", "🤝", "💌", "🐶", "🌱", "🧹", "🍳", "🛒", "📅", "⏰", "🧾", "♻️", "🎉", "⭐", "🔥", "✨"] },
];

type Props = {
  visible: boolean;
  current: string | null;
  hasPhoto: boolean;
  onPick: (emoji: string) => void;
  onPhoto: () => void;
  onRemovePhoto: () => void;
  onClose: () => void;
};

export function EmojiPicker({ visible, current, hasPhoto, onPick, onPhoto, onRemovePhoto, onClose }: Props) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [custom, setCustom] = useState("");
  const choose = (e: string) => { haptics.tap(); onPick(e); onClose(); };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: t.colors.overlay }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ maxHeight: "78%", backgroundColor: t.colors.elevated, borderTopLeftRadius: 28, borderTopRightRadius: 28,
        paddingTop: 10, paddingBottom: insets.bottom + 12 }}>
        <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border, marginBottom: 10 }} />
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, marginBottom: 8 }}>
          <Text variant="headline" style={{ flex: 1 }}>Choose an icon</Text>
          <Pressable onPress={onClose} hitSlop={10}><Text color="primary">Done</Text></Pressable>
        </View>

        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 20, marginBottom: 6 }}>
          <PressableScale onPress={() => { onClose(); onPhoto(); }} accessibilityLabel="Use a photo"
            style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 46,
              borderRadius: 16, backgroundColor: t.colors.primarySoft }}>
            <Ionicons name="image" size={18} color={t.colors.primary} />
            <Text variant="bodyStrong" color="primary">{hasPhoto ? "Change photo" : "Use a photo"}</Text>
          </PressableScale>
          {hasPhoto && (
            <PressableScale onPress={() => { onRemovePhoto(); onClose(); }} accessibilityLabel="Remove photo"
              style={{ height: 46, paddingHorizontal: 16, borderRadius: 16, backgroundColor: t.colors.dangerSoft, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="trash-outline" size={18} color={t.colors.danger} />
            </PressableScale>
          )}
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 14, paddingTop: 8 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <TextField label="Or type any emoji" value={custom} onChangeText={(v) => setCustom(lastGrapheme(v))}
                placeholder="😀" style={{ fontSize: 22 }} />
            </View>
            <Button title="Use" size="sm" disabled={!custom} onPress={() => { choose(custom); setCustom(""); }} style={{ height: 50 }} />
          </View>
          {EMOJI_GROUPS.map((g) => (
            <View key={g.title} style={{ gap: 8 }}>
              <Text variant="micro" color="muted">{g.title.toUpperCase()}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {g.emoji.map((e) => (
                  <Pressable key={e} onPress={() => choose(e)} accessibilityLabel={`Emoji ${e}`}
                    style={({ pressed }) => ({ width: "12.5%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 12,
                      backgroundColor: current === e && !hasPhoto ? t.colors.primarySoft : pressed ? t.colors.surfaceAlt : "transparent" })}>
                    <Text style={{ fontSize: 28, lineHeight: 36 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Keeps only the last user-perceived character (handles multi-codepoint emoji). */
function lastGrapheme(s: string): string {
  const Seg = (Intl as any).Segmenter;
  if (Seg) {
    const parts = [...new Seg(undefined, { granularity: "grapheme" }).segment(s)].map((p: any) => p.segment);
    return parts[parts.length - 1] ?? "";
  }
  return Array.from(s).slice(-2).join("");
}
