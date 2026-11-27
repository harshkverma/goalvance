import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { tierColors } from "@/theme/tokens";
import type { BadgeTier } from "@/types/models";
import { Text, type IconName } from "./ui";

/** Tiered medal: gradient disc + icon, with an optional streak number ribbon. Locked = muted. */
export function BadgeMedal({ tier, icon, size = 72, locked, label }:
  { tier: BadgeTier; icon: string; size?: number; locked?: boolean; label?: string }) {
  const t = useTheme();
  const [a, b] = tierColors[tier];
  const glyph = (icon in Ionicons.glyphMap ? icon : "ribbon") as IconName;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <LinearGradient
        colors={locked ? [t.colors.surfaceAlt, t.colors.track] : [a, b]}
        start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center",
          borderWidth: size * 0.05, borderColor: locked ? t.colors.border : "rgba(255,255,255,0.55)" }}
      >
        <View style={{ position: "absolute", top: size * 0.08, left: size * 0.18, width: size * 0.36, height: size * 0.18,
          borderRadius: size, backgroundColor: "rgba(255,255,255,0.28)", transform: [{ rotate: "-20deg" }],
          opacity: locked ? 0 : 1 }} />
        <Ionicons name={locked ? "lock-closed" : glyph} size={size * 0.42} color={locked ? t.colors.textSubtle : "#FFFFFF"} />
      </LinearGradient>
      {label && !locked && (
        <View style={{ position: "absolute", bottom: -size * 0.06, paddingHorizontal: 7, paddingVertical: 1,
          borderRadius: 10, backgroundColor: t.colors.text }}>
          <Text variant="micro" color={t.colors.background}>{label}</Text>
        </View>
      )}
    </View>
  );
}
