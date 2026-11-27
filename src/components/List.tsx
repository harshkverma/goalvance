import type { ReactNode } from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { PressableScale, Text, type IconName } from "./ui";

/** iOS-settings style grouped list. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text variant="micro" color="muted" style={{ marginLeft: 4, letterSpacing: 0.8 }}>{title.toUpperCase()}</Text>
      <View style={{ borderRadius: 20, backgroundColor: t.colors.surface, overflow: "hidden", ...t.shadow }}>{children}</View>
    </View>
  );
}

export function Row({ icon, label, value, onPress, right, destructive, last }:
  { icon: IconName; label: string; value?: string; onPress?: () => void; right?: ReactNode; destructive?: boolean; last?: boolean }) {
  const t = useTheme();
  const color = destructive ? t.colors.danger : t.colors.text;
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, minHeight: 54 }}>
      <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center",
        backgroundColor: destructive ? t.colors.dangerSoft : t.colors.surfaceAlt }}>
        <Ionicons name={icon} size={18} color={destructive ? t.colors.danger : t.colors.textMuted} />
      </View>
      <View style={{ flex: 1, alignSelf: "stretch", flexDirection: "row", alignItems: "center",
        borderBottomWidth: last ? 0 : 1, borderBottomColor: t.colors.border }}>
        <Text style={{ flex: 1, color }}>{label}</Text>
        {value && <Text variant="caption" color="muted" style={{ marginRight: 6 }}>{value}</Text>}
        {right ?? (onPress ? <Ionicons name="chevron-forward" size={17} color={t.colors.textSubtle} /> : null)}
      </View>
    </View>
  );
  return onPress ? <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>{body}</PressableScale> : body;
}
