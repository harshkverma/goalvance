import { Image } from "expo-image";
import { useTheme } from "@/theme/ThemeProvider";

const FULL = { light: require("../../assets/logo-full-light.png"), dark: require("../../assets/logo-full.png") };
const MARK = { light: require("../../assets/logo-mark-light.png"), dark: require("../../assets/logo-mark.png") };

/**
 * Goalvance logo that follows the app theme: navy + indigo on light backgrounds,
 * white + indigo on dark ones. `variant="mark"` shows only the G-arrow symbol.
 */
export function Logo({ variant = "full", width = 180 }: { variant?: "full" | "mark"; width?: number }) {
  const t = useTheme();
  const src = (variant === "full" ? FULL : MARK)[t.dark ? "dark" : "light"];
  const ratio = variant === "full" ? 642 / 981 : 470 / 532;
  return <Image source={src} style={{ width, height: width * ratio }} contentFit="contain" accessibilityLabel="Goalvance" />;
}
