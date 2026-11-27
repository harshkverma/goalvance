import { useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { useToast } from "@/stores/toast";
import { Text, type IconName } from "./ui";

/** Bottom snackbar with an optional action (e.g. Undo). Sits above the tab bar. */
export function ToastHost() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast((s) => s.current);
  const hide = useToast((s) => s.hide);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(hide, toast.duration ?? (toast.action ? 4500 : 2500));
    return () => clearTimeout(timer);
  }, [toast?.id]);

  if (!toast) return null;
  const iconColor = toast.tone === "error" ? t.colors.danger : toast.tone === "success" ? t.colors.success : "#FFFFFF";
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 96, alignItems: "center" }}>
      <Animated.View key={toast.id} entering={FadeInDown.springify().damping(18)} exiting={FadeOutDown.duration(180)}
        accessibilityLiveRegion="polite" accessibilityRole="alert"
        style={{
          flexDirection: "row", alignItems: "center", gap: 10, maxWidth: "92%", minHeight: 48,
          paddingLeft: 16, paddingRight: toast.action ? 6 : 18, borderRadius: 24,
          backgroundColor: t.dark ? "#2A2A3A" : "#14141F", ...t.shadow, shadowOpacity: 0.25,
        }}>
        {toast.icon && <Ionicons name={toast.icon as IconName} size={18} color={iconColor} />}
        <Text variant="bodyStrong" color="white" numberOfLines={2} style={{ flexShrink: 1, paddingVertical: 12 }}>{toast.message}</Text>
        {toast.action && (
          <Pressable onPress={() => { toast.action!.onPress(); hide(); }} hitSlop={8}
            style={{ paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" }}>
            <Text variant="bodyStrong" color="#A5A5FF">{toast.action.label}</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}
