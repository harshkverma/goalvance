import type { ComponentRef } from "react";
// Core design-system primitives: Text, Button, Card, Chip, IconButton, TextField, Screen, Segmented.
import { forwardRef, type ReactNode } from "react";
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type PressableProps, type ScrollViewProps, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import type { TypographyVariant } from "@/theme/tokens";
import { haptics } from "@/lib/haptics";

export type IconName = keyof typeof Ionicons.glyphMap;

// ---------- Text ----------
type TProps = TextProps & {
  variant?: TypographyVariant;
  color?: "text" | "muted" | "subtle" | "primary" | "danger" | "success" | "flame" | "white" | string;
  align?: TextStyle["textAlign"];
};
export function Text({ variant = "body", color = "text", align, style, ...rest }: TProps) {
  const t = useTheme();
  const map: Record<string, string> = {
    text: t.colors.text, muted: t.colors.textMuted, subtle: t.colors.textSubtle, primary: t.colors.primary,
    danger: t.colors.danger, success: t.colors.success, flame: t.colors.flame, white: "#FFFFFF",
  };
  return (
    <RNText
      maxFontSizeMultiplier={1.4}
      style={[t.typography[variant] as TextStyle, { color: map[color] ?? color, textAlign: align }, style]}
      {...rest}
    />
  );
}

// ---------- Pressable with scale ----------
export function PressableScale({ style, onPressIn, onPressOut, children, haptic = true, onPress, ...rest }:
  PressableProps & { style?: StyleProp<ViewStyle>; haptic?: boolean; children?: ReactNode }) {
  const scale = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPressIn={(e) => { scale.value = withSpring(0.97, { damping: 20, stiffness: 400 }); onPressIn?.(e); }}
      onPressOut={(e) => { scale.value = withSpring(1, { damping: 15, stiffness: 300 }); onPressOut?.(e); }}
      onPress={(e) => { if (haptic) haptics.tap(); onPress?.(e); }}
      {...rest}
    >
      <Animated.View style={[style, a]}>{children}</Animated.View>
    </Pressable>
  );
}

// ---------- Button ----------
type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "lg" | "sm";
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};
export function Button({ title, onPress, variant = "primary", size = "md", icon, loading, disabled, style, accessibilityLabel }: ButtonProps) {
  const t = useTheme();
  const bg = { primary: t.colors.primary, secondary: t.colors.surfaceAlt, ghost: "transparent", danger: t.colors.dangerSoft }[variant];
  const fg = { primary: "#FFFFFF", secondary: t.colors.text, ghost: t.colors.primary, danger: t.colors.danger }[variant];
  const h = { sm: 36, md: 48, lg: 56 }[size];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[{
        height: h, borderRadius: t.radius.pill, backgroundColor: bg, paddingHorizontal: size === "sm" ? 14 : 22,
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: disabled ? 0.5 : 1,
      }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon && <Ionicons name={icon} size={size === "sm" ? 16 : 19} color={fg} />}
          <Text variant={size === "sm" ? "caption" : "bodyStrong"} color={fg}>{title}</Text>
        </>
      )}
    </PressableScale>
  );
}

export function IconButton({ icon, onPress, label, tint, bg, size = 40 }:
  { icon: IconName; onPress?: () => void; label: string; tint?: string; bg?: string; size?: number }) {
  const t = useTheme();
  return (
    <PressableScale
      onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center",
        backgroundColor: bg ?? t.colors.surfaceAlt }}
    >
      <Ionicons name={icon} size={size * 0.5} color={tint ?? t.colors.text} />
    </PressableScale>
  );
}

// ---------- Card ----------
export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const t = useTheme();
  return (
    <View style={[{
      backgroundColor: t.colors.surface, borderRadius: t.radius.xl, padding: padded ? t.spacing.lg : 0,
      borderWidth: t.dark ? StyleSheet.hairlineWidth : 0, borderColor: t.colors.border,
    }, t.shadow, style]}>
      {children}
    </View>
  );
}

// ---------- Chip ----------
export function Chip({ label, selected, onPress, icon, tint }:
  { label: string; selected?: boolean; onPress?: () => void; icon?: IconName | string; tint?: string }) {
  const t = useTheme();
  const active = tint ?? t.colors.primary;
  const isIcon = icon && icon in Ionicons.glyphMap;
  return (
    <PressableScale
      onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
      style={{
        flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, height: 36,
        borderRadius: t.radius.pill, borderWidth: 1,
        borderColor: selected ? active : t.colors.border,
        backgroundColor: selected ? active + "1F" : t.colors.surface,
      }}
    >
      {icon && (isIcon
        ? <Ionicons name={icon as IconName} size={15} color={selected ? active : t.colors.textMuted} />
        : <Text variant="caption">{icon}</Text>)}
      <Text variant="caption" color={selected ? active : "text"}>{label}</Text>
    </PressableScale>
  );
}

// ---------- TextField ----------
export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextInputProps & { label?: string; hint?: string; suffix?: string }>(
  function TextField({ label, hint, suffix, style, ...rest }, ref) {
    const t = useTheme();
    // A single-line iOS TextInput clips glyphs when lineHeight is smaller than the font
    // (e.g. fontSize 28 with body's lineHeight 21), so derive the line height from the font size.
    const fontSize = (StyleSheet.flatten(style)?.fontSize as number | undefined) ?? t.typography.body.fontSize;
    const lineHeight = rest.multiline ? Math.round(fontSize * 1.4) : undefined;
    return (
      <View style={{ gap: 6 }}>
        {label && <Text variant="caption" color="muted">{label}</Text>}
        <View style={{
          flexDirection: "row", alignItems: "center", backgroundColor: t.colors.surfaceAlt,
          borderRadius: t.radius.lg, paddingHorizontal: 14, minHeight: 50,
        }}>
          <TextInput
            ref={ref}
            placeholderTextColor={t.colors.textSubtle}
            selectionColor={t.colors.primary}
            style={[t.typography.body, { flex: 1, color: t.colors.text, paddingVertical: 12 }, style, { lineHeight }]}
            {...rest}
          />
          {suffix && <Text variant="bodyStrong" color="muted">{suffix}</Text>}
        </View>
        {hint && <Text variant="caption" color="subtle">{hint}</Text>}
      </View>
    );
  },
);

// ---------- Segmented control ----------
export function Segmented<T extends string>({ value, options, onChange }:
  { value: T; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", backgroundColor: t.colors.surfaceAlt, borderRadius: t.radius.lg, padding: 4 }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value} onPress={() => { haptics.tap(); onChange(o.value); }}
            accessibilityRole="button" accessibilityState={{ selected: sel }}
            style={[{ flex: 1, height: 38, borderRadius: t.radius.md, alignItems: "center", justifyContent: "center",
              flexDirection: "row", gap: 6 }, sel && { backgroundColor: t.colors.surface, ...t.shadow }]}
          >
            {o.icon && <Ionicons name={o.icon} size={15} color={sel ? t.colors.text : t.colors.textMuted} />}
            <Text variant="caption" color={sel ? "text" : "muted"}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- Screen ----------
export function Screen({ children, scroll = true, edges = ["top"], contentStyle, ...scrollProps }:
  { children: ReactNode; scroll?: boolean; edges?: Edge[]; contentStyle?: StyleProp<ViewStyle> } & ScrollViewProps) {
  const t = useTheme();
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: t.colors.background }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[{ padding: t.spacing.xl, paddingBottom: 120, gap: t.spacing.lg }, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          {...scrollProps}
        >
          {children}
        </ScrollView>
      ) : children}
    </SafeAreaView>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
      <Text variant="headline">{title}</Text>
      {action && <Pressable onPress={onAction} hitSlop={8}><Text variant="caption" color="primary">{action}</Text></Pressable>}
    </View>
  );
}

export function EmptyState({ icon, title, body, action }:
  { icon: IconName; title: string; body: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 10 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: t.colors.primarySoft,
        alignItems: "center", justifyContent: "center", marginBottom: 6 }}>
        <Ionicons name={icon} size={32} color={t.colors.primary} />
      </View>
      <Text variant="headline" align="center">{title}</Text>
      <Text color="muted" align="center">{body}</Text>
      {action && <View style={{ marginTop: 10 }}>{action}</View>}
    </View>
  );
}
