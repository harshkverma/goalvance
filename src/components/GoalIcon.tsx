import { View } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/theme/ThemeProvider";
import type { Goal } from "@/types/models";
import { Text } from "./ui";

/** A goal's identity: its photo if set, otherwise its emoji on a tinted tile. */
export function GoalIcon({ goal, size = 48, radius }: { goal: Pick<Goal, "emoji" | "image_url" | "color">; size?: number; radius?: number }) {
  const t = useTheme();
  const r = radius ?? Math.round(size / 3);
  const color = goal.color ?? t.colors.primary;
  if (goal.image_url) {
    return <Image source={{ uri: goal.image_url }} style={{ width: size, height: size, borderRadius: r }} contentFit="cover" transition={150}
      accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: r, backgroundColor: color + (t.dark ? "33" : "1A"), alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }}>{goal.emoji ?? "🎯"}</Text>
    </View>
  );
}
