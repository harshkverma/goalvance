import type { BadgeTier } from "@/types/models";

const base = {
  primary: "#5B5BF7",
  primaryAlt: "#8B5CF6",
  flame: "#FF7A45",
  flameAlt: "#FFB547",
  success: "#22C55E",
  warning: "#F59E0B",
  danger: "#EF4444",
  white: "#FFFFFF",
};

export const lightColors = {
  ...base,
  background: "#F7F7FB",
  surface: "#FFFFFF",
  surfaceAlt: "#F0F0F7",
  elevated: "#FFFFFF",
  text: "#0E0E16",
  textMuted: "#6B6B80",
  textSubtle: "#9A9AAE",
  border: "#E6E6EF",
  primarySoft: "#EBEBFF",
  flameSoft: "#FFF0E8",
  successSoft: "#E7F8EE",
  dangerSoft: "#FDECEC",
  track: "#ECECF3",
  overlay: "rgba(14,14,22,0.45)",
  tabBar: "rgba(255,255,255,0.92)",
  bubbleUser: "#5B5BF7",
  bubbleUserText: "#FFFFFF",
  bubbleAssistant: "#FFFFFF",
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  ...base,
  primary: "#7C7CFF",
  background: "#0B0B12",
  surface: "#15151F",
  surfaceAlt: "#1D1D2A",
  elevated: "#1F1F2D",
  text: "#F4F4F8",
  textMuted: "#A0A0B6",
  textSubtle: "#6C6C82",
  border: "#262636",
  primarySoft: "#23234A",
  flameSoft: "#33201A",
  successSoft: "#14291D",
  dangerSoft: "#341A1C",
  track: "#262636",
  overlay: "rgba(0,0,0,0.6)",
  tabBar: "rgba(21,21,31,0.92)",
  bubbleUser: "#6A6AFB",
  bubbleUserText: "#FFFFFF",
  bubbleAssistant: "#1D1D2A",
};

export const tierColors: Record<BadgeTier, [string, string]> = {
  bronze: ["#E0A36A", "#A7652E"],
  silver: ["#D9DEE7", "#8F9AAB"],
  gold: ["#FFD66B", "#E59A1C"],
  platinum: ["#9EEADF", "#3FA99B"],
  diamond: ["#A8D8FF", "#5B5BF7"],
};

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, xxl: 28, pill: 999 } as const;

export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extrabold: "Inter_800ExtraBold",
} as const;

export const typography = {
  display: { fontFamily: fonts.extrabold, fontSize: 34, lineHeight: 40, letterSpacing: -0.8 },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  headline: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17 },
  micro: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.4 },
  number: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 32, letterSpacing: -0.6, fontVariant: ["tabular-nums"] as const },
} as const;

export type TypographyVariant = keyof typeof typography;

export const shadow = (dark: boolean) =>
  dark
    ? { shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 0 }
    : { shadowColor: "#1B1B3A", shadowOpacity: 0.07, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 3 };

/** Accent options (Plus). First entry is the brand default. */
export const ACCENTS: { name: string; color: string }[] = [
  { name: "Indigo", color: "#5B5BF7" },
  { name: "Violet", color: "#8B5CF6" },
  { name: "Ocean", color: "#0EA5E9" },
  { name: "Emerald", color: "#10B981" },
  { name: "Sunset", color: "#F97316" },
  { name: "Rose", color: "#F43F5E" },
  { name: "Graphite", color: "#475569" },
];
