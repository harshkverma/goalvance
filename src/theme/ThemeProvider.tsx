import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from "expo-router/react-navigation";
import { darkColors, lightColors, radius, shadow, spacing, typography, type ColorScheme } from "./tokens";
import { usePrefs } from "@/stores/prefs";

export type Theme = {
  dark: boolean;
  colors: ColorScheme;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  shadow: ReturnType<typeof shadow>;
};

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const mode = usePrefs((s) => s.themeMode);
  const accent = usePrefs((s) => s.accent);
  const dark = mode === "system" ? system === "dark" : mode === "dark";

  const theme = useMemo<Theme>(() => {
    const base = dark ? darkColors : lightColors;
    const colors = accent
      ? { ...base, primary: accent, bubbleUser: accent, primarySoft: mix(accent, base.background, dark ? 0.22 : 0.12) }
      : base;
    return { dark, colors, spacing, radius, typography, shadow: shadow(dark) };
  }, [dark, accent]);

  // Keeps the native root background in sync (no white flash on navigation in dark mode).
  useEffect(() => { SystemUI.setBackgroundColorAsync(theme.colors.background).catch(() => {}); }, [theme]);

  const navTheme = useMemo(() => {
    const b = dark ? DarkTheme : DefaultTheme;
    return {
      ...b,
      colors: {
        ...b.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.text,
        border: theme.colors.border,
      },
    };
  }, [dark, theme]);

  return (
    <ThemeContext.Provider value={theme}>
      <NavThemeProvider value={navTheme}>{children}</NavThemeProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error("useTheme must be used within ThemeProvider");
  return t;
}

/** Blends `hex` over `bg` at `ratio` (0..1) -> opaque hex. */
function mix(hex: string, bg: string, ratio: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(bg);
  return "#" + a.map((c, i) => Math.round(c * ratio + b[i]! * (1 - ratio)).toString(16).padStart(2, "0")).join("");
}
