import { useEffect, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/ThemeProvider";
import { Text } from "./ui";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const timing = { duration: 700, easing: Easing.out(Easing.cubic) };

/** Animated horizontal progress bar with gradient fill. */
export function ProgressBar({ value, color, height = 10, style }:
  { value: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0, Math.min(1, value)), timing); }, [value]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  const c = color ?? t.colors.primary;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[{ height, borderRadius: height, backgroundColor: t.colors.track, overflow: "hidden" }, style]}
    >
      <Animated.View style={[{ height: "100%", borderRadius: height, overflow: "hidden" }, fill]}>
        <LinearGradient colors={[c, shade(c, 0.18)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
      </Animated.View>
    </View>
  );
}

/** Animated circular progress ring with optional center content. */
export function ProgressRing({ value, size = 64, stroke = 7, color, children }:
  { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const t = useTheme();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const p = useSharedValue(0);
  useEffect(() => { p.value = withTiming(Math.max(0, Math.min(1, value)), timing); }, [value]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - p.value) }));
  const c = color ?? t.colors.primary;
  const id = `g${c.replace("#", "")}`;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Defs>
          <SvgGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c} />
            <Stop offset="1" stopColor={shade(c, 0.25)} />
          </SvgGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.colors.track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2} cy={size / 2} r={r} stroke={`url(#${id})`} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={`${circ} ${circ}`} animatedProps={props}
        />
      </Svg>
      {children}
    </View>
  );
}

export function StreakPill({ streak, unit = "day", atRisk }: { streak: number; unit?: string; atRisk?: boolean }) {
  const t = useTheme();
  const active = streak > 0;
  return (
    <View
      accessibilityLabel={`${streak} ${unit} streak${atRisk ? ", at risk today" : ""}`}
      style={{
        flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, height: 26, borderRadius: 13,
        backgroundColor: active ? t.colors.flameSoft : t.colors.surfaceAlt,
        borderWidth: atRisk ? 1 : 0, borderColor: t.colors.flame,
      }}>
      <Ionicons name="flame" size={14} color={active ? t.colors.flame : t.colors.textSubtle} />
      <Text variant="caption" color={active ? "flame" : "subtle"} style={{ fontVariant: ["tabular-nums"] }}>{streak}</Text>
    </View>
  );
}

/** Darkens (amount>0) a hex color. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * (1 - amount))));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
