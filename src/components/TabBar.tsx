import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { haptics } from "@/lib/haptics";
import { shade } from "./progress";
import { PressableScale, Text, type IconName } from "./ui";
import type { ComponentProps } from "react";
import type { Tabs } from "expo-router";

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const ITEMS: Record<string, { label: string; on: IconName; off: IconName }> = {
  index: { label: "Goals", on: "flag", off: "flag-outline" },
  badges: { label: "Badges", on: "ribbon", off: "ribbon-outline" },
  profile: { label: "Profile", on: "person-circle", off: "person-circle-outline" },
};

/** Tab bar: Goals · (+ AI coach) · Badges · Profile. The + opens the coach modal. */
export function TabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10);

  const tab = (name: string) => {
    const idx = state.routes.findIndex((r) => r.name === name);
    const route = state.routes[idx]!;
    const focused = state.index === idx;
    const item = ITEMS[name]!;
    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={item.label}
        onPress={() => {
          haptics.tap();

          const e = emitter.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });

          if (!focused && !e.defaultPrevented) {
            navigateToTab(route.key);
          }
        }}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3, paddingTop: 10 }}
      >
        <Ionicons name={focused ? item.on : item.off} size={24} color={focused ? t.colors.primary : t.colors.textSubtle} />
        <Text variant="micro" color={focused ? t.colors.primary : t.colors.textSubtle}>{item.label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
      <View style={[StyleSheet.absoluteFill, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.colors.border, overflow: "hidden" }]}>
        {Platform.OS === "ios"
          ? <BlurView tint={t.dark ? "dark" : "light"} intensity={85} style={StyleSheet.absoluteFill} />
          : <View style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.tabBar }]} />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-start", height: 58 + bottom, paddingBottom: bottom }}>
        {tab("index")}
        <View style={{ flex: 1, alignItems: "center" }}>
          <PressableScale
            onPress={() => { haptics.light(); router.push("/coach"); }}
            accessibilityRole="button"
            accessibilityLabel="Chat with your AI coach"
            style={{ marginTop: -22, borderRadius: 34, ...t.shadow, shadowColor: t.colors.primary, shadowOpacity: 0.45, shadowRadius: 14 }}
          >
            <LinearGradient
              colors={[t.colors.primary, shade(t.colors.primary, 0.25)]}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center",
                borderWidth: 4, borderColor: t.colors.background }}
            >
              <Ionicons name="add" size={32} color="#FFFFFF" />
            </LinearGradient>
          </PressableScale>
          <Text variant="micro" color="subtle" style={{ marginTop: 4 }}>Coach</Text>
        </View>
        {tab("badges")}
        {tab("profile")}
      </View>
    </View>
  );
}
